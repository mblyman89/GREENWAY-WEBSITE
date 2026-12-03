/**
 * src/app/admin/inventory/brands/page.tsx  (VB S3)
 *
 * The owner, verbatim: "add a page that you access from main inventory page.
 * This new page has a drop down selector, as well as filters, to select a
 * vendor to fix, edit, add brands, and then check off which products belong
 * to which brand." and "Select one or many, intelligence based on the name".
 *
 * Vendor dropdown (with how many on-hand products have no brand), filters,
 * name-based suggestions (brand-suggest-core, never auto-applied), and a
 * tick-and-move table whose ONE write path is assignBrandToLots (lots ->
 * drafts -> enrichment overlay -> website cards). Vendors are read-only here
 * (changing a vendor is owner-only, on the lot page).
 */
import Link from "next/link";
import { requirePermission } from "@/lib/auth/session";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { Breadcrumbs } from "@/components/admin/ux";
import { listVendors } from "@/lib/vendors/store";
import { liveCardKeys, readBrandsAndAliases, readMissingBrandCounts, readVendorLots } from "@/lib/inventory/brand-fixer-store";
import { readVendorDefaultBrand } from "@/lib/inventory/delivery-brand-store";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { suggestBrands, leadingSegment, brandFromName, buildBrandIndex } from "@/lib/inventory/brand-suggest-core";
import { BRAND_FIXER_PAGE_SIZE, brandCounts, filterFixerLots, fixerHref, parseFixerFilter, productLinkFor } from "@/lib/inventory/brand-fixer-core";
import { BrandFixerTable, type FixerBrandOption, type FixerSuggestion, type FixerTableRow } from "./BrandFixerTable";
import { addVendorBrandAction, assignBrandAction, setVendorDefaultBrandAction } from "./actions";

export const dynamic = "force-dynamic";

const CARD = "rounded-2xl border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4";
const CTL = "rounded border border-[var(--admin-border)] bg-[var(--admin-surface-2)] px-2 py-1 text-xs text-white";
const BTN = "rounded-full border border-white/20 px-3 py-1 text-xs font-semibold text-white/90 hover:border-[var(--admin-accent)]";

export default async function BrandFixerPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePermission("inventory.manage");
  const sp = await searchParams;
  const f = parseFixerFilter(sp);
  const msg = typeof sp.msg === "string" ? sp.msg : null;
  const err = typeof sp.err === "string" ? sp.err : null;

  const [vendors, missing, brandData] = await Promise.all([listVendors(), readMissingBrandCounts(), readBrandsAndAliases()]);
  const liveVendors = vendors.filter((v) => v.status !== "archived");
  const vendorById = new Map(vendors.map((v) => [v.id, v]));
  const brandName = new Map(brandData.brands.map((b) => [b.id, b.display_name ?? "Unnamed brand"]));
  const vendor = f.vendorId && f.vendorId !== "none" ? vendorById.get(f.vendorId) ?? null : null;

  // Vendor dropdown: most missing first, then A-Z.
  const options = liveVendors
    .map((v) => ({ id: v.id, name: v.display_name, missing: missing.byVendor.get(v.id) ?? 0 }))
    .sort((a, b) => b.missing - a.missing || a.name.localeCompare(b.name));
  const totalMissing = [...missing.byVendor.values()].reduce((a, b) => a + b, 0) + missing.noVendor;

  const hidden: Record<string, string> = {
    f_vendor: f.vendorId ?? "",
    f_show: f.show,
    f_brand: f.brandId ?? "",
    f_stock: f.onHandOnly ? "" : "all",
    f_q: f.q,
  };

  let body: React.ReactNode = null;
  if (f.vendorId) {
    const read = await readVendorLots(f.vendorId);
    if (!read.ok) {
      body = <p className="text-sm text-[var(--admin-gold)]">{read.error}</p>;
    } else {
      const lots = read.lots;
      const shown = filterFixerLots(lots, f);
      const start = (f.page - 1) * BRAND_FIXER_PAGE_SIZE;
      const pageRows = shown.slice(start, start + BRAND_FIXER_PAGE_SIZE);
      const counts = brandCounts(lots, brandName, f.onHandOnly);

      // Suggestions look at the lots in the current stock filter (not the brand filter).
      const pool = lots.filter((l) => !f.onHandOnly || l.onHand > 0);
      let defaultBrand: { id: string; name: string | null } | null = null;
      if (vendor && isSupabaseServiceConfigured) defaultBrand = await readVendorDefaultBrand(createSupabaseAdminClient(), vendor.id);
      const raw = suggestBrands({
        lots: pool.map((l) => ({ id: l.id, productName: l.productName, brandId: l.brandId })),
        vendorId: vendor?.id ?? null,
        vendorName: vendor?.display_name ?? null,
        vendorDefaultBrandId: defaultBrand?.id ?? null,
        brands: brandData.brands,
        aliases: brandData.aliases,
      });
      const index = buildBrandIndex(brandData.brands, brandData.aliases);
      const nameOf = new Map(pool.map((l) => [l.id, l.productName]));
      const suggestions: FixerSuggestion[] = raw.map((s) => {
        // The prefix to remember as an alias: the phrase the group shares.
        const first = s.lotIds[0] ? nameOf.get(s.lotIds[0]) ?? null : null;
        const prefix = s.kind === "existing" ? brandFromName(first, index, vendor?.id ?? null)?.phrase ?? null : s.kind === "new" ? leadingSegment(first) : null;
        return { key: s.key, kind: s.kind, brandId: s.brandId, brandName: s.brandName, lotIds: s.lotIds, rebrandCount: s.rebrandCount, reason: s.reason, prefix };
      });

      // Brand list: this vendor's brands first, then the brands its lots carry, then all others.
      const own = brandData.brands.filter((b) => vendor && b.vendor_id === vendor.id);
      const carried = new Set(lots.map((l) => l.brandId).filter(Boolean) as string[]);
      const homeName = (b: { vendor_id: string | null }) => (b.vendor_id ? vendorById.get(b.vendor_id)?.display_name ?? "another vendor" : null);
      const byName = (a: { display_name: string | null }, b: { display_name: string | null }) => (a.display_name ?? "").localeCompare(b.display_name ?? "");
      const brandOptions: FixerBrandOption[] = [
        ...own.sort(byName).map((b) => ({ id: b.id, name: b.display_name ?? "Unnamed", note: "this vendor" })),
        ...brandData.brands
          .filter((b) => !own.includes(b))
          .sort((a, b) => Number(carried.has(b.id)) - Number(carried.has(a.id)) || byName(a, b))
          .map((b) => ({ id: b.id, name: b.display_name ?? "Unnamed", note: homeName(b) })),
      ];

      // Fix-link rule 4: only a key on the published menu opens the product page.
      const live = await liveCardKeys(pageRows.map((l) => l.posProductKey));
      const rows: FixerTableRow[] = pageRows.map((l) => ({
        id: l.id,
        productName: l.productName ?? "(no name)",
        brandName: l.brandId ? brandName.get(l.brandId) ?? "Unknown brand" : null,
        onHand: l.onHand,
        status: l.status,
        lotCode: l.lotCode,
        posProductKey: l.posProductKey,
        productHref: productLinkFor(l.posProductKey, live),
      }));
      const pages = Math.max(1, Math.ceil(shown.length / BRAND_FIXER_PAGE_SIZE));

      body = (
        <div className="space-y-4">
          {!read.complete && <p className="text-sm text-[var(--admin-gold)]">Not every product could be read just now; the list may be short. Reload in a minute.</p>}
          <section className={CARD}>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-bold text-white">{vendor ? vendor.display_name : "Products with no vendor"}</h2>
                <div className="mt-2 flex flex-wrap gap-2">
                  {counts.map((c) => (
                    <Link
                      key={c.brandId ?? "none"}
                      href={fixerHref({ ...f, show: c.brandId ? "brand" : "missing", brandId: c.brandId, page: 1 })}
                      className={`rounded-full border px-3 py-1 text-xs ${
                        (c.brandId === null && f.show === "missing") || (c.brandId && f.brandId === c.brandId) ? "border-[var(--admin-accent)] text-white" : "border-white/15 text-white/70"
                      } ${c.brandId === null ? "text-[var(--admin-gold)]" : ""}`}
                    >
                      {c.name} · {c.count}
                    </Link>
                  ))}
                  <Link href={fixerHref({ ...f, show: "all", brandId: null, page: 1 })} className={`rounded-full border px-3 py-1 text-xs ${f.show === "all" ? "border-[var(--admin-accent)] text-white" : "border-white/15 text-white/70"}`}>
                    Everything · {lots.filter((l) => !f.onHandOnly || l.onHand > 0).length}
                  </Link>
                </div>
              </div>
              {vendor && (
                <div className="flex flex-col gap-2 text-xs">
                  <Link href={`/admin/vendors/${vendor.id}`} className="text-[var(--admin-accent)] hover:underline">
                    Open the vendor page
                  </Link>
                  <form action={addVendorBrandAction} className="flex items-center gap-2">
                    {Object.entries(hidden).map(([k, v]) => (
                      <input key={k} type="hidden" name={k} value={v} />
                    ))}
                    <input name="new_brand" placeholder="New brand name" maxLength={80} className={`${CTL} w-40`} />
                    <button type="submit" className={BTN}>
                      + Add brand to vendor
                    </button>
                  </form>
                  <form action={setVendorDefaultBrandAction} className="flex items-center gap-2">
                    {Object.entries(hidden).map(([k, v]) => (
                      <input key={k} type="hidden" name={k} value={v} />
                    ))}
                    <select name="default_brand_id" defaultValue={defaultBrand?.id ?? ""} className={`${CTL} max-w-[12rem]`}>
                      <option value="">No default brand</option>
                      {own.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.display_name}
                        </option>
                      ))}
                    </select>
                    <button type="submit" className={BTN} title="New deliveries from this vendor start with this brand">
                      Save default
                    </button>
                  </form>
                </div>
              )}
            </div>
          </section>

          <form method="get" action="/admin/inventory/brands" className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="vendor" value={f.vendorId} />
            {f.show !== "missing" && <input type="hidden" name="show" value={f.show} />}
            {f.brandId && <input type="hidden" name="brand" value={f.brandId} />}
            <input name="q" defaultValue={f.q} placeholder="Name contains..." className={`${CTL} w-56`} />
            <select name="stock" defaultValue={f.onHandOnly ? "" : "all"} className={CTL}>
              <option value="">On hand only</option>
              <option value="all">Include sold out</option>
            </select>
            <button type="submit" className={BTN}>
              Filter
            </button>
          </form>

          <BrandFixerTable rows={rows} suggestions={suggestions} brands={brandOptions} hidden={hidden} action={assignBrandAction} hiddenCount={Math.max(0, shown.length - start - pageRows.length)} />

          {pages > 1 && (
            <div className="flex items-center gap-3 text-xs text-white/70">
              {f.page > 1 && <Link href={fixerHref({ ...f, page: f.page - 1 })} className="text-[var(--admin-accent)]">Previous</Link>}
              <span>
                Page {f.page} of {pages}
              </span>
              {f.page < pages && <Link href={fixerHref({ ...f, page: f.page + 1 })} className="text-[var(--admin-accent)]">Next</Link>}
            </div>
          )}
        </div>
      );
    }
  }

  return (
    <div>
      <AdminPageHeader
        title="Vendors & brands"
        subtitle="Pick a vendor, tick products, move them to the right brand. Changes reach the inventory, intake memory, enrichment and every website card."
        breadcrumbs={<Breadcrumbs items={[{ label: "Inventory", href: "/admin/inventory" }, { label: "Vendors & brands" }]} />}
      />
      <div className="space-y-4 px-5 py-6 sm:px-8">
        {msg && <p className="rounded-xl border border-[var(--admin-accent)]/40 bg-[var(--admin-accent)]/10 px-4 py-2 text-sm text-white">{msg}</p>}
        {err && <p className="rounded-xl border border-[var(--admin-gold)]/40 bg-[var(--admin-gold-soft)] px-4 py-2 text-sm text-[var(--admin-gold)]">{err}</p>}

        <form method="get" action="/admin/inventory/brands" className={`${CARD} flex flex-wrap items-center gap-3`}>
          <label className="text-sm font-semibold text-white" htmlFor="vendor-pick">
            Vendor
          </label>
          <select id="vendor-pick" name="vendor" defaultValue={f.vendorId ?? ""} className={`${CTL} min-w-[18rem] text-sm`}>
            <option value="">Pick a vendor...</option>
            {missing.noVendor > 0 && <option value="none">Products with no vendor ({missing.noVendor})</option>}
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
                {o.missing > 0 ? ` (${o.missing} without a brand)` : ""}
              </option>
            ))}
          </select>
          <button type="submit" className={BTN}>
            Open
          </button>
          <span className="text-xs text-[var(--admin-text-faint)]">
            {missing.ok ? `${totalMissing} products on hand have no brand.` : "The missing-brand count could not be read completely."}
          </span>
        </form>

        {body ?? (
          <p className="text-sm text-[var(--admin-text-faint)]">
            Pick a vendor above. Vendors with the most products missing a brand are listed first. A vendor is its own brand unless it says otherwise; when a
            product name starts with a different brand (Rove from Clarity Farms), the suggestions will say so.
          </p>
        )}
      </div>
    </div>
  );
}
