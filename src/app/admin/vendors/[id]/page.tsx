import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth/session";
// SLICE 94: banking-vault badge — owner/admin only, masked tail, links to the vault.
import { can } from "@/lib/auth/roles";
import { getVendorBankDetails } from "@/lib/payments/payee-banking-store";
import { vendorBankingBadge } from "@/lib/payments/banking-vault-ui-core";
import { readVendorAchFlags, vendorAchCard } from "@/lib/payments/vendor-ach-enrollment-core";
import { resolveStaffNames } from "@/lib/promotions/promotions-store";
import { VendorAchCard } from "./VendorAchCard";
import { VendorEsignCard } from "./VendorEsignCard";
import { vendorEsignCard } from "@/lib/payments/vendor-esign-store";
import { AchDocumentDropCard } from "@/components/admin/ach/AchDocumentDropCard";
import { listAchDocuments } from "@/lib/payments/ach-document-store";
import { canDropDocuments } from "@/lib/payments/ach-document-intake-core";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { Breadcrumbs, StickyActionBar } from "@/components/admin/ux";
import { Button } from "@/components/admin/ui";
import { vendorListBackHref } from "@/lib/vendors/list-state-core";
import { getVendorById, listBrandsForVendor, publicMediaUrl } from "@/lib/vendors/store";
// VB S4: every product from this vendor (was 8 recent lots, SLICE 77).
import { liveCardKeys, readVendorLots } from "@/lib/inventory/brand-fixer-store";
import { fixerHref, productLinkFor } from "@/lib/inventory/brand-fixer-core";
import {
  filterVendorProducts,
  parseVendorProductsFilter,
  vendorBrandGroups,
  vendorProductsHref,
} from "@/lib/vendors/vendor-products-core";
// D246: what the manifests/invoices say about this business.
import { loadVendorPaperworkPanel } from "@/lib/vendors/vendor-ledger-server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Brand } from "@/lib/vendors/types";
import { vendorCompleteness } from "@/lib/vendors/completeness";
import { CompletenessMeter } from "@/components/admin/vendors/CompletenessMeter";
import { VendorCardPreview } from "@/components/admin/vendors/VendorCardPreview";
import { listSuggestions, isAiConfigured } from "@/lib/ai/suggestions";
import type { AiSuggestion } from "@/lib/enrichment/types";
import { AiDraftCard } from "@/components/admin/ai/AiDraftCard";
import { aiWebSearchModelId } from "@/lib/ai/provider";
import { VendorGeminiResearchCard } from "./VendorGeminiResearchCard";
import {
  updateVendor,
  setVendorStatus,
  updateBrand,
  setVendorDefaultBrandAction,
  addBrandToVendorAction,
  researchVendorAction,
  acceptVendorSuggestionAction,
  rejectVendorSuggestionAction,
  acceptSocialDraftAction,
  researchBrandAction,
  acceptBrandSuggestionAction,
  rejectBrandSuggestionAction,
  crawlVendorAction,
  crawlBrandAction,
  crawlVendorSocialAction,
  crawlBrandSocialAction,
  importHarvestImageAction,
} from "../actions";
import { HarvestImagePicker, parseImageLines } from "@/components/admin/ai/HarvestImagePicker";
import { VendorCrawlStatusChip } from "@/components/admin/kb/VendorCrawlStatusChip";
import { isCrawlerConfigured, crawlerHealth, getCrawlResumeState } from "@/lib/ai/crawler-client";

export const dynamic = "force-dynamic";
// Deep crawler research reads several pages politely (robots + per-domain
// delays), which can take a few minutes; the crawl server actions submitted
// from this page inherit this budget on Vercel.
export const maxDuration = 300;

const field = "rounded-lg border border-white/15 bg-black px-3 py-2 text-sm text-white outline-none focus:border-[var(--admin-accent)]";
const label = "text-xs font-medium text-white/60";

const FIELD_LABELS: Record<string, string> = {
  mission_statement: "Mission statement",
  about: "About",
  product_philosophy: "Product philosophy",
  research_products: "Product lineup found on their site (reference)",
  research_images: "Image candidates found on their site (reference)",
  research_logos: "Logo candidates found on their site (pick one)",
  research_discovery: "Candidate websites found by search (review before crawling)",
  research_coverage: "Crawl coverage report — did we get everything? (reference)",
  research_text: "Text found on their site — best paragraph per page (reference)",
};

/** Crawler research drafts that are reference-only: staff read/copy from them,
 * they can never be accepted into a profile field. */
const REFERENCE_FIELDS = new Set(["research_products", "research_images", "research_logos", "research_discovery", "research_coverage", "research_text"]);

/** SLICE 88: profile-field drafts staff can EDIT on the page before accepting.
 *  Matches the accept actions' allowlists — research_social saves structured
 *  handles (not prose) and image/reference drafts never write a field. */
const EDITABLE_FIELDS = new Set(["mission_statement", "about", "product_philosophy"]);

/** Crawler drafts that get the visual picker (Slice H3): thumbnails with
 * one-click Save / Set-as-logo instead of a wall of URLs. */
const IMAGE_FIELDS = new Set(["research_images", "research_logos"]);

async function logoUrlForMediaId(mediaId: string | null): Promise<string | null> {
  if (!mediaId) return null;
  const admin = createSupabaseAdminClient();
  const { data } = await admin.from("media_assets").select("storage_key").eq("id", mediaId).maybeSingle();
  return publicMediaUrl((data as { storage_key: string } | null)?.storage_key ?? null);
}

export default async function VendorEditPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; saved?: string; note?: string; from?: string; ok?: string; achdocs?: string; pq?: string; pbrand?: string; pstock?: string; ppage?: string }>;
}) {
  const session = await requirePermission("vendors.manage");
  // SLICE 94: only owner/admin (settings.manage) may see the banking badge —
  // managers who edit vendors never learn whether/where a vendor gets paid.
  const canSeeVault = can(session.profile.role, "settings.manage");
  const { id } = await params;
  const sp = await searchParams;
  // Task E: the list page encodes its active filter/sort/page state into a
  // `from` token so we can return the owner to the exact same filtered view.
  const backHref = vendorListBackHref(sp.from);
  const crawlerOn = isCrawlerConfigured();
  // Social (DF-9) is enabled only when the worker reports a Meta Graph token.
  // Probe health once (short timeout); falls back to false if the worker is down.
  const crawlerStatus = crawlerOn ? await crawlerHealth() : { ok: false, socialConfigured: false };
  const socialOn = Boolean(crawlerStatus.ok && crawlerStatus.socialConfigured);

  const vendor = await getVendorById(id);
  if (!vendor) notFound();
  // R39 S5: ACH document drop (managers + admins). Status only, no numbers.
  const achDocs = canDropDocuments(session.profile.role) ? await listAchDocuments({ payeeType: "vendor", payeeId: id }) : null;
  const [brands, vendorLogo, pendingSuggestions, vendorLots, paperwork] = await Promise.all([
    listBrandsForVendor(id),
    logoUrlForMediaId(vendor.logo_media_id),
    listSuggestions("vendor", id, "pending"),
    // VB S4: every lot from this vendor (paged read, completeness flagged).
    readVendorLots(id),
    loadVendorPaperworkPanel(id).catch(() => null),
  ]);

  // SLICE 94: vault lookup for the badge. Only fetched when the viewer holds
  // settings.manage (owner/admin) — managers never trigger a banking read.
  const vendorVault = canSeeVault
    ? await getVendorBankDetails(id)
    : { tableReady: false, record: null as null };
  const vaultBadge = canSeeVault
    ? vendorBankingBadge({
        hasRecord: Boolean(vendorVault.record),
        status: vendorVault.record?.status ?? null,
        verifiedAt: vendorVault.record?.verified_at ?? null,
        accountNumber: vendorVault.record?.account_number ?? null,
        bankName: vendorVault.record?.bank_name ?? null,
      })
    : null;
  // R39 S4: the ACH card (needs bank info / opted out). The flags ride on the
  // vendors row we already loaded with select *; before 0258 they are absent
  // and the card says so instead of pretending.
  const achFlags = canSeeVault ? readVendorAchFlags(vendor as unknown as Record<string, unknown>) : null;
  const achCard =
    achFlags && vaultBadge
      ? vendorAchCard(achFlags, {
          hasRecord: Boolean(vendorVault.record),
          status: vendorVault.record?.status ?? null,
          verifiedAt: vendorVault.record?.verified_at ?? null,
        })
      : null;
  // R39 S7: online sign-up card (owner/admin only, like the vault badge).
  const esignCard = canSeeVault ? await vendorEsignCard(id) : null;
  const optedOutByName =
    achFlags?.optedOutBy ? ((await resolveStaffNames([achFlags.optedOutBy])).get(achFlags.optedOutBy) ?? null) : null;

  const brandLogos = new Map<string, string | null>();
  for (const b of brands) brandLogos.set(b.id, await logoUrlForMediaId(b.logo_media_id));

  // R1: does this vendor's site have a saved, continuable crawl frontier?
  // Cheap read-only lookup; found:false on any worker hiccup (button hides).
  const resumeState =
    crawlerOn && vendor.website
      ? await getCrawlResumeState({ url: vendor.website, entityType: "vendor", entityId: id })
      : { found: false, pending: 0, visited: 0, runs: 0, totalPages: 0, updatedAt: 0 };

  // Pending AI drafts per brand (so each brand card can show its own review list).
  const brandSuggestions = new Map<string, AiSuggestion[]>();
  await Promise.all(
    brands.map(async (b) => {
      brandSuggestions.set(b.id, await listSuggestions("brand", b.id, "pending"));
    }),
  );

  const completeness = vendorCompleteness(vendor, Boolean(vendorLogo));

  // VB S4: the Products section (R1, R8). Brand names for every brand id the
  // lots carry: this vendor's brands, plus a brand that lives on another
  // vendor's page (allowed since S1) labelled by readVendorLots' caller below.
  const pf = parseVendorProductsFilter(sp);
  const lotsRes = vendorLots;
  const allLots = lotsRes.ok ? lotsRes.lots : [];
  const brandNames = new Map<string, string>(brands.map((b: Brand) => [b.id, b.display_name]));
  const foreignIds = [...new Set(allLots.map((l) => l.brandId).filter((b): b is string => Boolean(b) && !brandNames.has(b as string)))];
  if (foreignIds.length > 0) {
    const { data } = await createSupabaseAdminClient().from("brands").select("id, display_name").in("id", foreignIds.slice(0, 200));
    for (const r of (data ?? []) as { id: string; display_name: string }[]) brandNames.set(r.id, `${r.display_name} (another vendor's brand)`);
  }
  const groups = vendorBrandGroups(allLots, brandNames, pf.onHandOnly, brands.map((b: Brand) => b.id));
  const productCounts = new Map(vendorBrandGroups(allLots, brandNames, true).map((g) => [g.brandId, g.count]));
  const missingOnHand = productCounts.get(null) ?? 0;
  const view = filterVendorProducts(allLots, pf, brandNames);
  // Fix-link rule 4: only a key on the published menu opens the product page.
  const liveKeys = await liveCardKeys(view.rows.map((l) => l.posProductKey));
  const onHandTotal = allLots.filter((l) => l.onHand > 0).length;
  const fixerForVendor = fixerHref({ vendorId: vendor.id });

  return (
    <div>
      <AdminPageHeader
        title={vendor.display_name}
        // VB S8: live counts from this vendor's lots and brands (the stored
        // vendors.brand_count / product_count drift and showed 0).
        subtitle={`${brands.length} brand${brands.length === 1 ? "" : "s"} · ${onHandTotal} on hand · ${allLots.length} lots received · ${vendor.status}`}
        breadcrumbs={
          <Breadcrumbs
            items={[
              // Both crumbs carry the active list filters so either one returns
              // the owner to the exact same filtered/sorted/paged view.
              { label: "Vendors & Brands", href: backHref },
              { label: vendor.display_name },
            ]}
          />
        }
        action={
          <Link href={backHref} className="rounded-full border border-white/15 px-4 py-2 text-xs text-white/80 hover:border-[var(--admin-accent)] hover:text-white">
            ← All vendors
          </Link>
        }
      />

      <div className="px-5 py-6 sm:px-8">
        {sp.error && (
          <div className="mb-6 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">{decodeURIComponent(sp.error)}</div>
        )}
        {sp.ok && (
          <div className="mb-6 rounded-lg border border-[var(--admin-accent)]/40 bg-[var(--admin-accent)]/10 px-4 py-3 text-sm text-[var(--admin-accent)]">{decodeURIComponent(sp.ok)}</div>
        )}
        {sp.saved && (
          <div className="mb-6 rounded-lg border border-[var(--admin-accent)]/40 bg-[var(--admin-accent)]/10 px-4 py-3 text-sm text-[var(--admin-accent)]">
            {sp.note ? decodeURIComponent(sp.note) : "Saved."}
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
          {/* LEFT: editing */}
          <div className="space-y-8">
            {/* VB S4 (R1, R8): every product from this vendor comes first. */}
            <section id="products" className="space-y-4 rounded-xl border border-white/10 bg-[#0a0a0a] p-5" data-testid="vendor-products">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-white">Products ({onHandTotal} on hand · {allLots.length} ever received)</h2>
                  <p className="text-xs text-white/45">Every product from this vendor, grouped by brand. A brand change here reaches the shop cards, intake and sales.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link href={fixerForVendor} className="rounded-full bg-[var(--admin-accent)] px-4 py-2 text-xs font-bold text-black hover:opacity-90" data-testid="vendor-products-fix">
                    Fix brands{missingOnHand > 0 ? ` (${missingOnHand} missing)` : ""} →
                  </Link>
                  <Link href={`/admin/inventory?vendor=${vendor.id}`} className="rounded-full border border-white/15 px-4 py-2 text-xs text-white/80 hover:border-[var(--admin-accent)] hover:text-white">
                    Open in Inventory →
                  </Link>
                </div>
              </div>
              {!lotsRes.ok ? (
                <p className="text-xs text-red-300">{lotsRes.error}</p>
              ) : (
                <>
                  {!lotsRes.complete && <p className="text-xs text-[var(--admin-gold)]">Partial read: some products could not be loaded. Reload the page.</p>}
                  {missingOnHand > 0 && (
                    <p className="rounded-lg border border-[var(--admin-gold)]/40 bg-[var(--admin-gold)]/10 px-3 py-2 text-xs text-[var(--admin-gold)]" data-testid="vendor-products-missing">
                      {missingOnHand} product{missingOnHand === 1 ? " is" : "s are"} on hand with no brand. Shop cards fall back to the vendor name until a brand is set.{" "}
                      <Link href={fixerForVendor} className="font-semibold underline">Give them a brand</Link>
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <Link href={vendorProductsHref(vendor.id, { ...pf, brand: "", page: 1 })} className={`rounded-full border px-3 py-1 text-xs ${pf.brand === "" ? "border-[var(--admin-accent)] text-white" : "border-white/15 text-white/60 hover:text-white"}`}>
                      All brands
                    </Link>
                    {groups.map((g) => {
                      const key = g.brandId ?? "none";
                      return (
                        <Link key={key} href={vendorProductsHref(vendor.id, { ...pf, brand: key, page: 1 })} className={`rounded-full border px-3 py-1 text-xs ${pf.brand === key ? "border-[var(--admin-accent)] text-white" : g.brandId === null ? "border-[var(--admin-gold)]/50 text-[var(--admin-gold)]" : "border-white/15 text-white/60 hover:text-white"}`}>
                          {g.name} · {g.count}
                        </Link>
                      );
                    })}
                  </div>
                  <form method="get" action={`/admin/vendors/${vendor.id}#products`} className="flex flex-wrap items-end gap-2">
                    {pf.brand && <input type="hidden" name="pbrand" value={pf.brand} />}
                    <input name="pq" defaultValue={pf.q} placeholder="Search this vendor's products or brands" className={`${field} min-w-[16rem] flex-1`} />
                    <select name="pstock" defaultValue={pf.onHandOnly ? "" : "all"} className={field}>
                      <option value="">On hand only</option>
                      <option value="all">Include sold out</option>
                    </select>
                    <Button type="submit" variant="neutral" size="sm">Search</Button>
                  </form>
                  {view.total === 0 ? (
                    <p className="text-xs text-white/45">
                      {allLots.length === 0
                        ? "No products are linked to this vendor yet. They link automatically when a manifest from this vendor is accepted."
                        : "Nothing matches this search."}
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="text-white/40">
                          <tr>
                            <th className="py-2 pr-3 font-medium">Product</th>
                            <th className="py-2 pr-3 font-medium">Brand</th>
                            <th className="py-2 pr-3 text-right font-medium">On hand</th>
                            <th className="py-2 font-medium">Links</th>
                          </tr>
                        </thead>
                        <tbody>
                          {view.rows.map((l) => (
                            <tr key={l.id} className="border-t border-white/5">
                              <td className="py-2 pr-3 text-white/85">{l.productName ?? l.lotCode ?? "Unnamed lot"}</td>
                              <td className="py-2 pr-3">
                                {l.brandId ? (
                                  <Link href={fixerHref({ vendorId: vendor.id, show: "brand", brandId: l.brandId })} className="text-white/70 hover:underline">{brandNames.get(l.brandId) ?? "Unknown brand"}</Link>
                                ) : (
                                  <span className="text-[var(--admin-gold)]">No brand</span>
                                )}
                              </td>
                              <td className="py-2 pr-3 text-right text-white/60">{l.onHand > 0 ? l.onHand : l.status}</td>
                              <td className="space-x-3 py-2 whitespace-nowrap">
                                <Link href={`/admin/inventory/${l.id}?back=/admin/vendors/${vendor.id}`} className="text-[var(--admin-accent)] hover:underline">Lot</Link>
                                {(() => {
                                  const pl = productLinkFor(l.posProductKey, liveKeys);
                                  return pl ? <Link href={pl.href} className="text-[var(--admin-accent)] hover:underline">{pl.label}</Link> : null;
                                })()}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {view.pages > 1 && (
                    <div className="flex items-center justify-between text-xs text-white/50">
                      <span>Page {view.page} of {view.pages} · {view.total} products</span>
                      <span className="space-x-3">
                        {view.page > 1 && <Link href={vendorProductsHref(vendor.id, { ...pf, page: view.page - 1 })} className="text-[var(--admin-accent)] hover:underline">← Previous</Link>}
                        {view.page < view.pages && <Link href={vendorProductsHref(vendor.id, { ...pf, page: view.page + 1 })} className="text-[var(--admin-accent)] hover:underline">Next →</Link>}
                      </span>
                    </div>
                  )}
                </>
              )}
            </section>

            {/* Publish toggle */}
            <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0a0a0a] p-5">
              <div>
                <h2 className="text-sm font-semibold text-white">Status: <span className={vendor.status === "published" ? "text-[var(--admin-accent)]" : "text-[var(--admin-orange)]"}>{vendor.status}</span></h2>
                <p className="text-xs text-white/40">Published vendors appear on the public vendors page.</p>
              </div>
              <form action={setVendorStatus}>
                <input type="hidden" name="id" value={vendor.id} />
                <input type="hidden" name="status" value={vendor.status === "published" ? "draft" : "published"} />
                <Button type="submit" variant={vendor.status === "published" ? "neutral" : "confirm"}>
                  {vendor.status === "published" ? "Unpublish" : "Publish vendor"}
                </Button>
              </form>
            </section>

            {/* VB S4 (R8): company details, then payments (ACH). */}
            <h2 id="company" className="pt-2 text-xs font-semibold uppercase tracking-wide text-white/40">Company details & payments</h2>
            {/* Profile form */}
            <form action={updateVendor} className="space-y-5 rounded-xl border border-white/10 bg-[#0a0a0a] p-5">
              <input type="hidden" name="id" value={vendor.id} />
              <h2 className="text-sm font-semibold text-white">Vendor profile</h2>

              <div className="flex items-center gap-4">
                <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-lg border border-white/10 bg-black">
                  {vendorLogo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img loading="lazy" decoding="async" src={vendorLogo} alt="" className="h-full w-full object-contain" />
                  ) : (
                    <span className="text-2xl font-bold text-white/30">{vendor.display_name.charAt(0)}</span>
                  )}
                </div>
                <label className="flex flex-col gap-1">
                  <span className={label}>Logo (PNG/JPG/WEBP/SVG/GIF, max 4 MB)</span>
                  <input name="logo" type="file" accept="image/*" className={`${field} file:mr-2 file:rounded file:border-0 file:bg-[var(--admin-accent)] file:px-2 file:py-1 file:text-xs file:font-bold file:text-black`} />
                </label>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="flex flex-col gap-1"><span className={label}>Display name</span><input name="display_name" defaultValue={vendor.display_name} className={field} /></label>
                <label className="flex flex-col gap-1"><span className={label}>Legal name</span><input name="legal_name" defaultValue={vendor.legal_name ?? ""} className={field} /></label>
                <label className="flex flex-col gap-1"><span className={label}>DBA (doing business as)</span><input name="dba" defaultValue={vendor.dba ?? ""} className={field} /></label>
                <label className="flex flex-col gap-1"><span className={label}>Vendor number</span><input name="vendor_number" defaultValue={vendor.vendor_number ?? ""} placeholder="Cultivera VendorNo" className={field} /></label>
                <label className="flex flex-col gap-1"><span className={label}>WA license number</span><input name="license_number" defaultValue={vendor.license_number ?? ""} placeholder="Origin licensee number (auto-fills manifests)" className={field} /></label>
                <label className="flex flex-col gap-1"><span className={label}>Website</span><input name="website" defaultValue={vendor.website ?? ""} placeholder="https://" className={field} /></label>
                <label className="flex flex-col gap-1"><span className={label}>Email</span><input name="email" defaultValue={vendor.email ?? ""} className={field} /></label>
                <label className="flex flex-col gap-1"><span className={label}>Phone</span><input name="phone" defaultValue={vendor.phone ?? ""} className={field} /></label>
                <label className="flex flex-col gap-1"><span className={label}>Instagram</span><input name="instagram" defaultValue={vendor.social_json?.instagram ?? ""} placeholder="@handle or URL" className={field} /></label>
                <label className="flex flex-col gap-1"><span className={label}>Facebook</span><input name="facebook" defaultValue={vendor.social_json?.facebook ?? ""} className={field} /></label>
                {/* H12a: the full typed platform set. The profile save rebuilds
                    social_json from these inputs, so every platform the
                    research_social accept can write MUST round-trip here or it
                    would be wiped on the next save. */}
                <label className="flex flex-col gap-1"><span className={label}>Twitter / X</span><input name="twitter" defaultValue={vendor.social_json?.twitter ?? ""} placeholder="@handle or URL" className={field} /></label>
                <label className="flex flex-col gap-1"><span className={label}>TikTok</span><input name="tiktok" defaultValue={vendor.social_json?.tiktok ?? ""} placeholder="@handle or URL" className={field} /></label>
                <label className="flex flex-col gap-1"><span className={label}>YouTube</span><input name="youtube" defaultValue={vendor.social_json?.youtube ?? ""} placeholder="channel URL" className={field} /></label>
                <label className="flex flex-col gap-1"><span className={label}>LinkedIn</span><input name="linkedin" defaultValue={vendor.social_json?.linkedin ?? ""} placeholder="company URL" className={field} /></label>
              </div>

              <label className="flex flex-col gap-1"><span className={label}>Mission statement</span><textarea name="mission_statement" defaultValue={vendor.mission_statement ?? ""} rows={2} className={field} /></label>
              <label className="flex flex-col gap-1"><span className={label}>About</span><textarea name="about" defaultValue={vendor.about ?? ""} rows={4} className={field} /></label>
              <label className="flex flex-col gap-1"><span className={label}>Product philosophy</span><textarea name="product_philosophy" defaultValue={vendor.product_philosophy ?? ""} rows={2} className={field} /></label>
              {/* Shipping address */}
              <div className="rounded-lg border border-white/10 p-4">
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-white/50">Shipping address</h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="flex flex-col gap-1 sm:col-span-2"><span className={label}>Address line 1</span><input name="shipping_address1" defaultValue={vendor.shipping_address1 ?? ""} className={field} /></label>
                  <label className="flex flex-col gap-1 sm:col-span-2"><span className={label}>Address line 2</span><input name="shipping_address2" defaultValue={vendor.shipping_address2 ?? ""} className={field} /></label>
                  <label className="flex flex-col gap-1"><span className={label}>City</span><input name="shipping_city" defaultValue={vendor.shipping_city ?? ""} className={field} /></label>
                  <label className="flex flex-col gap-1"><span className={label}>State</span><input name="shipping_state" defaultValue={vendor.shipping_state ?? ""} className={field} /></label>
                  <label className="flex flex-col gap-1"><span className={label}>ZIP</span><input name="shipping_zip" defaultValue={vendor.shipping_zip ?? ""} className={field} /></label>
                </div>
              </div>

              {/* Billing address */}
              <div className="rounded-lg border border-white/10 p-4">
                <h3 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-white/50">
                  Billing address
                  {vendor.billing_same_as_shipping ? <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-medium normal-case text-white/60">same as shipping</span> : null}
                </h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="flex flex-col gap-1 sm:col-span-2"><span className={label}>Address line 1</span><input name="billing_address1" defaultValue={vendor.billing_address1 ?? ""} className={field} /></label>
                  <label className="flex flex-col gap-1 sm:col-span-2"><span className={label}>Address line 2</span><input name="billing_address2" defaultValue={vendor.billing_address2 ?? ""} className={field} /></label>
                  <label className="flex flex-col gap-1"><span className={label}>City</span><input name="billing_city" defaultValue={vendor.billing_city ?? ""} className={field} /></label>
                  <label className="flex flex-col gap-1"><span className={label}>State</span><input name="billing_state" defaultValue={vendor.billing_state ?? ""} className={field} /></label>
                  <label className="flex flex-col gap-1"><span className={label}>ZIP</span><input name="billing_zip" defaultValue={vendor.billing_zip ?? ""} className={field} /></label>
                </div>
              </div>

              {/* Ops facts (read-only, from the POS export) */}
              {(vendor.is_active !== null || vendor.total_accepted_ytd_cents !== null || vendor.last_accepted_at) ? (
                <div className="flex flex-wrap gap-x-6 gap-y-1 rounded-lg border border-white/10 p-4 text-xs text-white/60">
                  {vendor.is_active !== null ? <span>Status: <span className={vendor.is_active ? "text-[var(--admin-accent)]" : "text-white/40"}>{vendor.is_active ? "Active" : "Inactive"}</span></span> : null}
                  {vendor.total_accepted_ytd_cents !== null ? <span>Accepted YTD: <span className="text-white">${(vendor.total_accepted_ytd_cents / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></span> : null}
                  {vendor.last_accepted_at ? <span>Last accepted: <span className="text-white">{new Date(vendor.last_accepted_at).toLocaleDateString()}</span></span> : null}
                </div>
              ) : null}

              <label className="flex flex-col gap-1"><span className={label}>Sage 50 Vendor ID</span><input name="sage_vendor_id" defaultValue={vendor.sage_vendor_id ?? ""} placeholder="e.g. 01-TWO HEADS" className={field} /><span className="text-[10px] text-white/35">Must match this vendor&apos;s ID in your Sage 50 company. Required for Purchases/Payments exports on the Accounting tab.</span></label>
              <label className="flex flex-col gap-1"><span className={label}>Vendor-day notes (internal)</span><input name="vendor_day_notes" defaultValue={vendor.vendor_day_notes ?? ""} className={field} /></label>
              <label className="flex flex-col gap-1"><span className={label}>Internal notes (never public)</span><textarea name="internal_notes" defaultValue={vendor.internal_notes ?? ""} rows={2} className={field} /></label>

              {/* GW-035: pinned save — on this long profile form the button
                  stays reachable without scrolling back down. */}
              <StickyActionBar status="Edits are not saved until you press Save profile" statusTone="warning">
                <Button type="submit" variant="primary">Save profile</Button>
              </StickyActionBar>
            </form>

            <div id="ach" className="grid gap-4 xl:grid-cols-2">
              {/* SLICE 94: banking-vault badge — visible to owner/admin only.
                  Masked tail only; full numbers never reach this page. Editing
                  happens in the vault (Admin → Banking), never here. */}
              {vaultBadge && achCard && achFlags && (
                <VendorAchCard
                  vendorId={vendor.id}
                  card={achCard}
                  flags={achFlags}
                  vaultBadge={vaultBadge}
                  hasVaultRecord={Boolean(vendorVault.record)}
                  optedOutByName={optedOutByName}
                />
              )}
              {esignCard && (
                <VendorEsignCard
                  vendorId={vendor.id}
                  vendorEmail={vendor.email ?? null}
                  vendorName={vendor.legal_name || vendor.display_name}
                  optedOut={Boolean(achFlags?.optedOut)}
                  data={esignCard}
                />
              )}
              {achDocs && (
                <AchDocumentDropCard
                  payeeType="vendor"
                  payeeId={vendor.id}
                  returnTo={`/admin/vendors/${vendor.id}`}
                  documents={achDocs.documents}
                  canReview={canSeeVault}
                  tableReady={achDocs.tableReady}
                  showAll={sp.achdocs === "all"}
                  toggleHref={`/admin/vendors/${vendor.id}${sp.achdocs === "all" ? "" : "?achdocs=all"}`}
                />
              )}
            </div>

            {/* VB S4 (R2, R8): brands, with an easy add-brand form and product counts. */}
            <section id="brands" className="space-y-3 rounded-xl border border-white/10 bg-[#0a0a0a] p-5" data-testid="vendor-brands-summary">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-white">Brands ({brands.length})</h2>
                <Link href={fixerForVendor} className="text-xs font-semibold text-[var(--admin-accent)] hover:underline">Move products between brands →</Link>
              </div>
              {brands.length > 0 && (
                <ul className="grid gap-2 sm:grid-cols-2">
                  {brands.map((b: Brand) => (
                    <li key={b.id} className="flex items-center gap-3 rounded-lg border border-white/10 bg-black/40 px-3 py-2">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded border border-white/10 bg-black">
                        {brandLogos.get(b.id) ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img loading="lazy" decoding="async" src={brandLogos.get(b.id)!} alt="" className="h-full w-full object-contain" />
                        ) : (
                          <span className="text-xs font-bold text-white/30">{b.display_name.charAt(0)}</span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <a href={`#brand-${b.id}`} className="block truncate text-xs font-semibold text-white hover:underline">{b.display_name}</a>
                        <span className="text-[11px] text-white/45">
                          {productCounts.get(b.id) ?? 0} on hand{vendor.default_brand_id === b.id ? " · default" : ""} · {b.status}
                        </span>
                      </div>
                      <Link href={fixerHref({ vendorId: vendor.id, show: "brand", brandId: b.id })} className="shrink-0 text-[11px] text-[var(--admin-accent)] hover:underline">Products →</Link>
                    </li>
                  ))}
                </ul>
              )}
              <form action={addBrandToVendorAction} className="flex flex-wrap items-end gap-2" data-testid="vendor-add-brand">
                <input type="hidden" name="id" value={vendor.id} />
                <label className="flex min-w-[16rem] flex-1 flex-col gap-1">
                  <span className={label}>Add a brand to this vendor</span>
                  <input name="new_brand" required maxLength={80} placeholder="e.g. Rove" className={field} />
                </label>
                <Button type="submit" variant="confirm" size="sm">Add brand</Button>
              </form>
              <p className="text-[11px] text-white/40">A name that already exists is reused, never duplicated. Edit each brand&rsquo;s logo, story and status below.</p>
            </section>

            {/* R37 S5: the brand remembered for this vendor (0257). Intake
                fills it into manifest lines with no brand; Product onboarding
                sets it when a delivery is branded. */}
            <form
              id="default-brand"
              action={setVendorDefaultBrandAction}
              className="flex flex-wrap items-end gap-3 rounded-xl border border-white/10 bg-[#0a0a0a] p-5"
              data-testid="vendor-default-brand"
            >
              <input type="hidden" name="id" value={vendor.id} />
              <label className="flex min-w-[16rem] flex-col gap-1">
                <span className={label}>Default brand for deliveries</span>
                {vendor.default_brand_id === undefined ? (
                  <span className="text-xs text-white/50" data-testid="vendor-default-brand-migration">
                    Needs database migration 0257_delivery_brand.sql. Until then, brands are still set on Product onboarding, but they are not remembered per vendor.
                  </span>
                ) : (
                  <select name="default_brand_id" defaultValue={vendor.default_brand_id ?? ""} className={field}>
                    <option value="">No default (each delivery names its own)</option>
                    {brands.map((b: Brand) => (
                      <option key={b.id} value={b.id}>{b.display_name}</option>
                    ))}
                  </select>
                )}
              </label>
              {vendor.default_brand_id !== undefined && (
                <Button type="submit" variant="neutral" size="sm">Save default brand</Button>
              )}
              <p className="w-full text-[11px] text-white/40">
                Fills every product line of the next delivery that arrives with no brand of its own. It is set for you the first time you brand a delivery on Inventory → Product onboarding.
              </p>
            </form>

            {/* Brands */}
            <section className="space-y-4">
              <h2 className="text-sm font-semibold text-white">Edit brands (logo, story, status)</h2>
              {brands.map((b: Brand) => (
                <form key={b.id} id={`brand-${b.id}`} action={updateBrand} className="space-y-4 rounded-xl border border-white/10 bg-[#0a0a0a] p-5">
                  <input type="hidden" name="id" value={b.id} />
                  <input type="hidden" name="vendorId" value={vendor.id} />
                  <div className="flex items-center gap-3">
                    <div className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-lg border border-white/10 bg-black">
                      {brandLogos.get(b.id) ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img loading="lazy" decoding="async" src={brandLogos.get(b.id)!} alt="" className="h-full w-full object-contain" />
                      ) : (
                        <span className="text-sm font-bold text-white/30">{b.display_name.charAt(0)}</span>
                      )}
                    </div>
                    <div className="flex-1">
                      <input name="display_name" defaultValue={b.display_name} className={`${field} w-full font-semibold`} />
                    </div>
                    <select name="status" defaultValue={b.status} className={field}>
                      <option value="draft">Draft</option>
                      <option value="published">Published</option>
                    </select>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="flex flex-col gap-1"><span className={label}>Website</span><input name="website" defaultValue={b.website ?? ""} className={field} /></label>
                    <label className="flex flex-col gap-1"><span className={label}>Brand logo</span><input name="logo" type="file" accept="image/*" className={`${field} file:mr-2 file:rounded file:border-0 file:bg-[var(--admin-accent)] file:px-2 file:py-1 file:text-xs file:font-bold file:text-black`} /></label>
                  </div>
                  <label className="flex flex-col gap-1"><span className={label}>Mission statement</span><textarea name="mission_statement" defaultValue={b.mission_statement ?? ""} rows={2} className={field} /></label>
                  <label className="flex flex-col gap-1"><span className={label}>About</span><textarea name="about" defaultValue={b.about ?? ""} rows={2} className={field} /></label>
                  <label className="flex flex-col gap-1"><span className={label}>Product philosophy</span><textarea name="product_philosophy" defaultValue={b.product_philosophy ?? ""} rows={2} className={field} /></label>
                  <Button type="submit" variant="neutral">Save brand</Button>

                  {/* Brand-level Research with AI */}
                  <div className="mt-2 space-y-3 rounded-lg border border-[var(--admin-accent)]/20 bg-[var(--admin-accent)]/[0.03] p-4">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-white">✨ Research this brand with AI</span>
                      {!isAiConfigured && (
                        <span className="rounded-full border border-[var(--admin-gold)]/40 bg-[var(--admin-gold)]/10 px-2 py-0.5 text-[10px] font-semibold text-[var(--admin-gold)]">Not set up</span>
                      )}
                    </div>
                    <p className="text-[11px] text-white/45">
                      Drafts a mission, about, and product-philosophy paragraph as <strong>suggestions</strong>. Nothing
                      saves until you Accept. Always read and edit before publishing.
                    </p>
                    {isAiConfigured && (
                      <div className="flex flex-wrap items-end gap-2">
                        <input form={`brand-ai-${b.id}`} name="instruction" placeholder="Optional hint (e.g. organic outdoor flower)" className={`${field} min-w-[14rem] flex-1`} />
                        <Button form={`brand-ai-${b.id}`} type="submit" variant="special" size="sm">
                          ✨ Draft brand profile
                        </Button>
                      </div>
                    )}
                    {(brandSuggestions.get(b.id)?.length ?? 0) > 0 && (
                      <div className="space-y-2">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-white/40">
                          {brandSuggestions.get(b.id)!.length} draft{brandSuggestions.get(b.id)!.length === 1 ? "" : "s"} awaiting review
                        </p>
                        {brandSuggestions.get(b.id)!.map((s) => (
                          <AiDraftCard
                            key={s.id}
                            fieldLabel={FIELD_LABELS[s.field_key] ?? s.field_key}
                            value={IMAGE_FIELDS.has(s.field_key) ? null : s.suggested_value}
                            model={s.model}
                            source={s.source}
                            confidence={s.confidence}
                            acceptAction={s.field_key === "research_social" ? acceptSocialDraftAction : acceptBrandSuggestionAction}
                            rejectAction={rejectBrandSuggestionAction}
                            hiddenFields={{ suggestionId: s.id, brandId: b.id, vendorId: vendor.id }}
                            acceptLabel={s.field_key === "research_social" ? "✓ Save handles to profile" : "✓ Accept"}
                            referenceOnly={REFERENCE_FIELDS.has(s.field_key)}
                            editable={EDITABLE_FIELDS.has(s.field_key)}
                            footer={
                              IMAGE_FIELDS.has(s.field_key) ? (
                                <HarvestImagePicker
                                  items={parseImageLines(s.suggested_value)}
                                  entityType="brand"
                                  entityId={b.id}
                                  vendorId={vendor.id}
                                  importAction={importHarvestImageAction}
                                />
                              ) : undefined
                            }
                          />
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Brand-level Research with the crawler (DF-6): grounded drafts from a real page */}
                  <div className="mt-2 space-y-3 rounded-lg border border-[var(--admin-purple)]/20 bg-[var(--admin-purple)]/[0.03] p-4">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-white">🔎 Research this brand with the crawler</span>
                      {!crawlerOn && (
                        <span className="rounded-full border border-[var(--admin-gold)]/40 bg-[var(--admin-gold)]/10 px-2 py-0.5 text-[10px] font-semibold text-[var(--admin-gold)]">Not set up</span>
                      )}
                    </div>
                    <p className="text-[11px] text-white/45">
                      Walks the brand&rsquo;s official site in the background (a few minutes) and drafts
                      <strong> only</strong> what the pages actually say (about, mission, product philosophy).
                      Every field is verified against the source and compliance-checked. You&rsquo;ll be taken to
                      the Harvest Console to watch progress; nothing saves until you Accept.
                    </p>
                    {crawlerOn ? (
                      <div className="flex flex-wrap items-end gap-2">
                        <input
                          form={`brand-crawl-${b.id}`}
                          name="url"
                          type="url"
                          defaultValue={b.website ?? ""}
                          placeholder="https://brand-official-site.com"
                          className={`${field} min-w-[16rem] flex-1`}
                        />
                        <Button form={`brand-crawl-${b.id}`} type="submit" variant="special" size="sm">
                          🔎 Research
                        </Button>
                      </div>
                    ) : (
                      <p className="text-[11px] text-white/40">
                        Set <code className="rounded bg-black/40 px-1">CRAWLER_BASE_URL</code> and{" "}
                        <code className="rounded bg-black/40 px-1">CRAWLER_SHARED_SECRET</code> to enable
                        (see <code className="rounded bg-black/40 px-1">crawler/docs/RUNBOOK.md</code>).
                      </p>
                    )}
                  </div>

                  {/* Brand-level Pull from Instagram (DF-9): sanctioned Business Discovery */}
                  <div className="mt-2 space-y-3 rounded-lg border border-[var(--admin-purple)]/20 bg-[var(--admin-purple)]/[0.03] p-4">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-white">📸 Pull this brand from Instagram</span>
                      {!socialOn && (
                        <span className="rounded-full border border-[var(--admin-gold)]/40 bg-[var(--admin-gold)]/10 px-2 py-0.5 text-[10px] font-semibold text-[var(--admin-gold)]">Not set up</span>
                      )}
                    </div>
                    <p className="text-[11px] text-white/45">
                      Reads the brand&rsquo;s <strong>public</strong> Instagram business profile via Meta&rsquo;s official
                      API and drafts an <strong>about</strong> from the bio plus image candidates. Verified +
                      compliance-checked, drafts only. No logins, no fake accounts.
                    </p>
                    {socialOn ? (
                      <div className="flex flex-wrap items-end gap-2">
                        <input
                          form={`brand-social-${b.id}`}
                          name="handle"
                          type="text"
                          placeholder="@brand_handle"
                          className={`${field} min-w-[14rem] flex-1`}
                        />
                        <Button form={`brand-social-${b.id}`} type="submit" variant="special" size="sm">
                          📸 Pull
                        </Button>
                      </div>
                    ) : (
                      <p className="text-[11px] text-white/40">
                        Needs a Greenway IG <strong>Business</strong> account + Meta token
                        (see <code className="rounded bg-black/40 px-1">crawler/docs/SOCIAL_SETUP.md</code>).
                      </p>
                    )}
                  </div>
                </form>
              ))}
              {/* Standalone forms for the brand-AI buttons (can't nest <form> inside the brand <form>). */}
              {brands.map((b: Brand) => (
                <form key={`brand-ai-${b.id}`} id={`brand-ai-${b.id}`} action={researchBrandAction} className="hidden">
                  <input type="hidden" name="brandId" value={b.id} />
                  <input type="hidden" name="vendorId" value={vendor.id} />
                </form>
              ))}
              {/* Standalone forms for the brand crawler buttons (can't nest <form> inside the brand <form>). */}
              {crawlerOn && brands.map((b: Brand) => (
                <form key={`brand-crawl-${b.id}`} id={`brand-crawl-${b.id}`} action={crawlBrandAction} className="hidden">
                  <input type="hidden" name="brandId" value={b.id} />
                  <input type="hidden" name="vendorId" value={vendor.id} />
                </form>
              ))}
              {/* Standalone forms for the brand social buttons. */}
              {socialOn && brands.map((b: Brand) => (
                <form key={`brand-social-${b.id}`} id={`brand-social-${b.id}`} action={crawlBrandSocialAction} className="hidden">
                  <input type="hidden" name="brandId" value={b.id} />
                  <input type="hidden" name="vendorId" value={vendor.id} />
                </form>
              ))}
              {brands.length === 0 && <p className="text-sm text-white/50">No brands linked to this vendor.</p>}
            </section>
            {/* VB S4 (R8): AI research last, folded away until needed. */}
            <details className="group" open={pendingSuggestions.length > 0}>
              <summary className="cursor-pointer list-none rounded-xl border border-white/10 bg-[#0a0a0a] px-5 py-3 text-sm font-semibold text-white hover:border-[var(--admin-accent)]/40">
                ✨ Research with AI <span className="text-xs font-normal text-white/45">({pendingSuggestions.length} draft{pendingSuggestions.length === 1 ? "" : "s"} waiting, open to research or review)</span>
              </summary>
              <div className="mt-3">
            {/* Research with AI */}
            <section id="ai-drafts" className="space-y-4 rounded-xl border border-[var(--admin-accent)]/20 bg-[var(--admin-accent)]/[0.03] p-5">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                  <span>✨ Research with AI</span>
                  {!isAiConfigured && (
                    <span className="rounded-full border border-[var(--admin-gold)]/40 bg-[var(--admin-gold)]/10 px-2 py-0.5 text-[10px] font-semibold text-[var(--admin-gold)]">
                      Not set up
                    </span>
                  )}
                </h2>
                <p className="mt-1 text-xs text-white/50">
                  Drafts a mission statement, about, and product-philosophy paragraph as <strong>suggestions</strong>. Nothing is saved until
                  you click <em>Accept</em>. The AI writes a tasteful starting point from the name — always read and edit
                  it before publishing.
                </p>
                {/* SLICE 89: live status of the newest crawl that targets THIS
                    vendor — pulses while running, lights up green when the
                    drafts are ready. State lives on the crawler worker, so it
                    survives leaving and returning to this page. */}
                {crawlerOn && (
                  <div className="mt-2">
                    <VendorCrawlStatusChip vendorId={vendor.id} />
                  </div>
                )}
              </div>

              {isAiConfigured ? (
                <form action={researchVendorAction} className="space-y-3">
                  <input type="hidden" name="id" value={vendor.id} />
                  <label className="flex flex-col gap-1">
                    <span className={label}>Optional hint (e.g. &quot;family-owned Spokane farm, organic flower&quot;)</span>
                    <input name="instruction" placeholder="Anything you know about them…" className={field} />
                  </label>
                  <Button type="submit" variant="special">
                    ✨ Draft profile with AI
                  </Button>
                </form>
              ) : (
                <p className="rounded-lg border border-[var(--admin-gold)]/20 bg-[var(--admin-gold)]/5 px-3 py-2 text-xs text-[var(--admin-gold)]">
                  Add an <code className="rounded bg-black/40 px-1">AI_API_KEY</code> to enable AI drafting (see the email/AI setup docs).
                </p>
              )}

              {/* R49 S7: Google Gemini grounded research (step 1). Results are
                  shown live and never stored; staff save individual fields as
                  drafts. Grounded links are never handed to the crawler. */}
              <VendorGeminiResearchCard
                vendorId={vendor.id}
                vendorName={vendor.display_name}
                aiEnabled={isAiConfigured}
                geminiSelected={/^gemini/i.test(aiWebSearchModelId)}
                modelId={aiWebSearchModelId}
              />

              {/* Research with the crawler (DF-6): grounded drafts from a real page.
                  R49 S7: "step 2" -- prefilled only from the SAVED website field. */}
              <div className="rounded-lg border border-[var(--admin-purple)]/25 bg-[var(--admin-purple)]/[0.04] p-4">
                <h3 className="flex items-center gap-2 text-xs font-semibold text-[var(--admin-purple)]">
                  <span>🔎 Research with the crawler (step 2)</span>
                  {!crawlerOn && (
                    <span className="rounded-full border border-[var(--admin-gold)]/40 bg-[var(--admin-gold)]/10 px-2 py-0.5 text-[10px] font-semibold text-[var(--admin-gold)]">
                      Not set up
                    </span>
                  )}
                </h3>
                <p className="mt-1 text-[11px] text-white/50">
                  Uses the website saved in this vendor&rsquo;s profile (or paste their official site). The crawler walks the <strong>whole site</strong> in
                  the background (a few minutes), extracts only what it can <strong>verify on the page</strong>,
                  runs the same compliance checks, and adds <strong>drafts</strong> below for your review.
                  You&rsquo;ll be taken to the Harvest Console to watch progress. Nothing is published.
                </p>
                {crawlerOn ? (
                  <>
                    <form action={crawlVendorAction} className="mt-3 flex flex-col gap-2 sm:flex-row">
                      <input type="hidden" name="id" value={vendor.id} />
                      <input
                        name="url"
                        type="url"
                        required
                        placeholder="https://vendor-website.com/about"
                        className={`${field} flex-1`}
                        defaultValue={vendor.website ?? ""}
                      />
                      <Button type="submit" variant="special" className="shrink-0">
                        🔎 Research
                      </Button>
                    </form>
                    {/* R1: the crawl stopped at the page budget with pages still
                        queued — offer to CONTINUE it. Already-read pages are
                        skipped, so no time or credits are wasted re-crawling. */}
                    {resumeState.found && resumeState.pending > 0 && vendor.website && (
                      <form action={crawlVendorAction} className="mt-2">
                        <input type="hidden" name="id" value={vendor.id} />
                        <input type="hidden" name="url" value={vendor.website} />
                        <input type="hidden" name="continue" value="1" />
                        <Button
                          type="submit"
                          variant="save"
                          size="sm"
                          title={`${resumeState.totalPages} page(s) read across ${resumeState.runs} run(s); ${resumeState.pending} discovered page(s) still unread. Continuing never re-fetches what was already read.`}
                        >
                          ⏩ Continue crawl — {resumeState.pending} page{resumeState.pending === 1 ? "" : "s"} left ({resumeState.totalPages} read so far)
                        </Button>
                      </form>
                    )}
                  </>
                ) : (
                  <p className="mt-2 rounded-lg border border-[var(--admin-gold)]/20 bg-[var(--admin-gold)]/5 px-3 py-2 text-[11px] text-[var(--admin-gold)]">
                    Set <code className="rounded bg-black/40 px-1">CRAWLER_BASE_URL</code> and{" "}
                    <code className="rounded bg-black/40 px-1">CRAWLER_SHARED_SECRET</code> to enable web research
                    (see <code className="rounded bg-black/40 px-1">crawler/docs/RUNBOOK.md</code>).
                  </p>
                )}
              </div>

              {/* Pull from social (DF-9): sanctioned Instagram Business Discovery */}
              <div className="rounded-lg border border-[var(--admin-purple)]/25 bg-[var(--admin-purple)]/[0.04] p-4">
                <h3 className="flex items-center gap-2 text-xs font-semibold text-[var(--admin-purple)]">
                  <span>📸 Pull from Instagram</span>
                  {!socialOn && (
                    <span className="rounded-full border border-[var(--admin-gold)]/40 bg-[var(--admin-gold)]/10 px-2 py-0.5 text-[10px] font-semibold text-[var(--admin-gold)]">
                      Not set up
                    </span>
                  )}
                </h3>
                <p className="mt-1 text-[11px] text-white/50">
                  For vendors that live on social. Reads their <strong>public</strong> Instagram business
                  profile through Meta&rsquo;s official API and drafts an <strong>about</strong> from their bio +
                  image candidates — verified and compliance-checked, drafts only. No logins, no fake accounts.
                </p>
                {socialOn ? (
                  <form action={crawlVendorSocialAction} className="mt-3 flex flex-col gap-2 sm:flex-row">
                    <input type="hidden" name="id" value={vendor.id} />
                    <input
                      name="handle"
                      type="text"
                      required
                      placeholder="@vendor_handle"
                      className={`${field} flex-1`}
                    />
                    <Button type="submit" variant="special" className="shrink-0">
                      📸 Pull
                    </Button>
                  </form>
                ) : (
                  <p className="mt-2 rounded-lg border border-[var(--admin-gold)]/20 bg-[var(--admin-gold)]/5 px-3 py-2 text-[11px] text-[var(--admin-gold)]">
                    Set up a Greenway Instagram <strong>Business</strong> account + Meta token to enable
                    (see <code className="rounded bg-black/40 px-1">crawler/docs/SOCIAL_SETUP.md</code>).
                  </p>
                )}
              </div>

              {/* Pending AI suggestions to review */}
              {pendingSuggestions.length > 0 && (
                <div className="space-y-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-white/40">
                    {pendingSuggestions.length} draft{pendingSuggestions.length === 1 ? "" : "s"} awaiting your review
                  </p>
                  {pendingSuggestions.map((s) => (
                    <AiDraftCard
                      key={s.id}
                      fieldLabel={FIELD_LABELS[s.field_key] ?? s.field_key}
                      value={IMAGE_FIELDS.has(s.field_key) ? null : s.suggested_value}
                      model={s.model}
                      source={s.source}
                      confidence={s.confidence}
                      acceptAction={s.field_key === "research_social" ? acceptSocialDraftAction : acceptVendorSuggestionAction}
                      rejectAction={rejectVendorSuggestionAction}
                      hiddenFields={{ suggestionId: s.id, vendorId: vendor.id }}
                      acceptLabel={s.field_key === "research_social" ? "✓ Save handles to profile" : undefined}
                      referenceOnly={REFERENCE_FIELDS.has(s.field_key)}
                      editable={EDITABLE_FIELDS.has(s.field_key)}
                      footer={
                        IMAGE_FIELDS.has(s.field_key) ? (
                          <HarvestImagePicker
                            items={parseImageLines(s.suggested_value)}
                            entityType="vendor"
                            entityId={vendor.id}
                            vendorId={vendor.id}
                            importAction={importHarvestImageAction}
                          />
                        ) : undefined
                      }
                    />
                  ))}
                </div>
              )}
            </section>

              </div>
            </details>
          </div>

          {/* RIGHT: completeness + live preview */}
          <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
            <CompletenessMeter result={completeness} />
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-white/40">Public card preview</p>
              <VendorCardPreview vendor={vendor} logoUrl={vendorLogo} />
            </div>

            {/* D246: facts from the manifests/invoices (state transfer records). */}
            {paperwork && (
              <section id="paperwork-facts" className="rounded-xl border border-white/10 bg-[#0a0a0a] p-5">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-white">What the paperwork says</h2>
                  <Link href="/admin/vendors/ledger" className="text-xs font-semibold text-[var(--admin-accent)] hover:underline">
                    All vendors →
                  </Link>
                </div>
                {paperwork.facts.licenses.length === 0 ? (
                  <p className="text-xs text-white/45">No manifest or invoice in the archive names this business&rsquo;s license yet.</p>
                ) : (
                  <ul className="space-y-1 text-xs">
                    {paperwork.facts.licenses.map((l) => (
                      <li key={l.license} className="flex justify-between gap-2 text-white/80">
                        <span>
                          License <strong>{l.license}</strong>
                          {l.onCard ? "" : " (not on a card)"}
                          {l.labels.length ? <span className="text-white/45"> · printed as {l.labels.join(" / ")}</span> : null}
                        </span>
                        <span className="shrink-0 text-white/45">
                          {l.docs} doc{l.docs === 1 ? "" : "s"}{l.lastSeen ? ` · last ${l.lastSeen}` : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {paperwork.facts.ubis.length > 0 && (
                  <p className="mt-2 text-xs text-white/45">UBI (business): {paperwork.facts.ubis.join(", ")}</p>
                )}
                {paperwork.facts.cardLicenseSeenOnPaperwork === false && (
                  <p className="mt-2 text-xs text-[var(--admin-gold)]">This card&rsquo;s license number has never appeared on a manifest. Check it.</p>
                )}
                {paperwork.misfiled.length > 0 && (
                  <div className="mt-3">
                    <p className="text-xs font-semibold text-[var(--admin-gold)]">Lots here that the paperwork puts somewhere else:</p>
                    <ul className="mt-1 space-y-1 text-xs text-white/70">
                      {paperwork.misfiled.map((m) => (
                        <li key={m.lotId}>
                          <Link href={`/admin/inventory/${m.lotId}`} className="hover:underline">{m.productName ?? "Lot"}</Link>
                          <span className="text-white/45">
                            {" "}· license {m.license ?? "?"}
                            {m.kind === "unknown_license" ? " (on no card)" : m.targetName ? ` → ${m.targetName}` : ""}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-1 text-xs text-white/45">Fix these on <Link href="/admin/vendors/ledger" className="underline">What the paperwork says</Link>.</p>
                  </div>
                )}
                {paperwork.problems.length > 0 && <p className="mt-2 text-xs text-[var(--admin-gold)]">Partial read: {paperwork.problems.join("; ")}</p>}
              </section>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
