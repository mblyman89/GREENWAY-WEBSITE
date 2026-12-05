import Link from "next/link";
import { requirePermission } from "@/lib/auth/session";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { Breadcrumbs, HelpPanel, EmptyState } from "@/components/admin/ux";
import { StatCard } from "@/components/admin/StatCard";
import { Input, Select, Button } from "@/components/admin/ui";
import { listVendors, vendorLogoUrls, vendorInventoryFacts, vendorAchReadyIds } from "@/lib/vendors/store";
import { can } from "@/lib/auth/roles";
import { vendorCompleteness } from "@/lib/vendors/completeness";
import { CompletenessMeter } from "@/components/admin/vendors/CompletenessMeter";
import { computeVendorStats, vendorGapInsights } from "@/lib/insight/vendors";
import { pickVendorListParams, vendorDetailHref, resolveVendorScope } from "@/lib/vendors/list-state-core";
import { withBackParam } from "@/lib/admin/back-link-core";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 60;

type Params = {
  q?: string;
  status?: string;
  scope?: string; // "" = current (default) | "all" | "unused" | legacy "mine"
  active?: string; // "true" | "false" | ""
  license?: string; // "has" | "missing" | ""
  itype?: string; // inventory_type filter
  icat?: string; // inventory category filter
  page?: string;
  /** VB S7: "all" widens the What's missing banner from current vendors to every vendor. */
  gaps?: string;
  /** S31: a vendor action's refusal (e.g. "Vendor not found."), shown not dropped. */
  error?: string;
};

export default async function VendorsPage({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {
  const session = await requirePermission("vendors.manage");
  const sp = await searchParams;
  const { q, status, scope, active, license, itype, icat } = sp;
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  // Task E: the active filter/sort/page state, carried into each vendor card's
  // detail link so the detail page can send the owner back to this exact view.
  const listParams = pickVendorListParams(sp);

  if (!isSupabaseServiceConfigured) {
    return (
      <div>
        <AdminPageHeader title="Vendors & Brands" subtitle="Manage vendor profiles, logos, and brands." />
        <div className="px-5 py-6 sm:px-8">
          <div className="rounded-[var(--admin-radius-lg)] border border-[var(--admin-gold)]/30 bg-[var(--admin-gold-soft)] p-5 text-sm text-[var(--admin-gold)]">
            The database isn&apos;t fully set up yet. Once your administrator
            finishes the one-time setup, vendors and brands will appear here.
          </div>
        </div>
      </div>
    );
  }

  // Full vendor set (paged past the 1000-row PostgREST cap) + inventory facts.
  const [stored, inv] = await Promise.all([listVendors(), vendorInventoryFacts()]);
  // VB S8: show LIVE counts (from the lots), not the stored counters that
  // drift. product_count = lots on hand, brand_count = brands on its lots.
  const all = stored.map((v) => {
    const lc = inv.liveCounts.get(v.id);
    return { ...v, product_count: lc?.onHand ?? 0, brand_count: lc?.brands ?? 0 };
  });

  // ── Apply filters (server-rendered, URL-driven) ────────────────────────────
  let filtered = all;
  if (status) filtered = filtered.filter((v) => v.status === status);
  if (active === "true") filtered = filtered.filter((v) => v.is_active === true);
  if (active === "false") filtered = filtered.filter((v) => v.is_active === false);
  if (license === "has") filtered = filtered.filter((v) => Boolean(v.license_number));
  if (license === "missing") filtered = filtered.filter((v) => !v.license_number);
  // SLICE 79: the default view is CURRENT vendors (product in inventory);
  // the full statewide directory and never-used vendors sit behind the filter.
  // Legacy "mine" URLs map to "current"; with zero inventory the page falls
  // back to "all" so the default view is never a confusing blank list.
  const scopeResolution = resolveVendorScope(scope, inv.vendorIds.size > 0);
  if (scopeResolution.effective === "current") {
    filtered = filtered.filter((v) => inv.vendorIds.has(v.id));
  } else if (scopeResolution.effective === "unused") {
    filtered = filtered.filter((v) => !inv.vendorIds.has(v.id));
  }
  if (itype) filtered = filtered.filter((v) => inv.typesByVendor.get(v.id)?.has(itype));
  if (icat) filtered = filtered.filter((v) => inv.categoriesByVendor.get(v.id)?.has(icat));
  if (q) {
    const needle = q.toLowerCase();
    filtered = filtered.filter(
      (v) =>
        v.display_name.toLowerCase().includes(needle) ||
        (v.dba ?? "").toLowerCase().includes(needle) ||
        (v.license_number ?? "").toLowerCase().includes(needle),
    );
  }

  // ── UI pagination (60 cards/page keeps 1,775 vendors fast) ────────────────
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * PAGE_SIZE;
  const visible = filtered.slice(start, start + PAGE_SIZE);

  // Logos only for the visible page (fast); stats on the FULL set.
  const logos = await vendorLogoUrls(visible);
  const allLogos = await vendorLogoUrls(all.filter((v) => v.logo_media_id));

  // VB S7: stats and "What's missing" describe CURRENT vendors (product in
  // inventory) unless the owner widens the banner. ACH is part of completeness
  // for viewers who may see banking (owner/admin, like the vendor page badge);
  // the read is ids + status only and drops out if it fails.
  const achReady = can(session.profile.role, "settings.manage") ? await vendorAchReadyIds(all) : null;
  const achFn = achReady ? (id: string) => achReady.has(id) : undefined;
  const hasLogoFn = (id: string) => Boolean(allLogos.get(id));
  const current = inv.vendorIds.size > 0 ? all.filter((v) => inv.vendorIds.has(v.id)) : all;
  const gapsAll = sp.gaps === "all";
  const stats = computeVendorStats(current, hasLogoFn, achFn);
  const gapStats = gapsAll ? computeVendorStats(all, hasLogoFn, achFn) : stats;
  const gapInsights = vendorGapInsights(gapStats).filter((g) => !(g.key === "no-products" && !gapsAll));
  const publishedCount = current.filter((v) => v.status === "published").length;
  const completeCount = current.filter((v) => vendorCompleteness(v, hasLogoFn(v.id), achFn?.(v.id)).percent >= 100).length;
  const gapsHref = (wide: boolean) => {
    const params = new URLSearchParams(listParams as Record<string, string>);
    if (wide) params.set("gaps", "all");
    else params.delete("gaps");
    const qs = params.toString();
    return `/admin/vendors${qs ? `?${qs}` : ""}`;
  };

  /** Preserve current filters in pagination links. */
  const pageHref = (p: number) => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (status) params.set("status", status);
    if (scope) params.set("scope", scope);
    if (active) params.set("active", active);
    if (license) params.set("license", license);
    if (itype) params.set("itype", itype);
    if (icat) params.set("icat", icat);
    if (sp.gaps === "all") params.set("gaps", "all");
    if (p > 1) params.set("page", String(p));
    const qs = params.toString();
    return `/admin/vendors${qs ? `?${qs}` : ""}`;
  };

  return (
    <div>
      <AdminPageHeader
        title="Vendors & Brands"
        subtitle="Build out vendor profiles — logo, mission, contact — then publish them to the public vendors page."
        breadcrumbs={<Breadcrumbs items={[{ label: "Vendors & Brands" }]} />}
        help={
          <HelpPanel
            id="vendors"
            title="How vendor profiles work"
            steps={[
              "The list opens on your current vendors — suppliers you actually stock.",
              "Open a vendor or brand.",
              "Add a logo, short mission, and contact details.",
              "Publish so it appears on your vendors page.",
            ]}
          >
            <p>
              The directory holds every licensed vendor in the state. “My
              vendors” narrows it to suppliers with product in your inventory,
              and the type/category filters find vendors by what they supply.
            </p>
          </HelpPanel>
        }
      />

      <div className="space-y-6 px-5 py-6 sm:px-8">
        {sp.error && (
          <div role="alert" className="rounded-lg border border-[var(--admin-orange)]/40 bg-[var(--admin-orange)]/10 px-4 py-2 text-sm text-[var(--admin-orange)]">
            {sp.error}
          </div>
        )}
        {/* Import action — bring vendors/brands in from a Cultivera export. */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-[var(--admin-text-faint)]">
            Import your vendor or brand list from a spreadsheet export.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {/* Task F: combine producer-processor cards that exist 2–3× because
                the same business holds multiple LCB licenses. */}
            <Link
              href={withBackParam("/admin/vendors/merge", sp)}
              className="inline-flex items-center gap-2 rounded-[var(--admin-radius)] border border-[var(--admin-border)] bg-[var(--admin-surface-2)] px-4 py-2 text-sm font-semibold text-white shadow-[var(--admin-shadow-sm)] hover:bg-[var(--admin-surface-hover)]"
            >
              <span aria-hidden>🔀</span> Combine duplicates
            </Link>
            {/* D246: vendor facts from the manifests/invoices (license -> lots). */}
            <Link
              href={withBackParam("/admin/vendors/ledger", sp)}
              className="inline-flex items-center gap-2 rounded-[var(--admin-radius)] border border-[var(--admin-border)] bg-[var(--admin-surface-2)] px-4 py-2 text-sm font-semibold text-white shadow-[var(--admin-shadow-sm)] hover:bg-[var(--admin-surface-hover)]"
            >
              <span aria-hidden>📑</span> What the paperwork says
            </Link>
            <Link
              href={withBackParam("/admin/vendors/import", sp)}
              className="inline-flex items-center gap-2 rounded-[var(--admin-radius)] bg-[var(--admin-orange)] px-4 py-2 text-sm font-semibold text-black shadow-[var(--admin-shadow-sm)] hover:brightness-110"
            >
              <span aria-hidden>⬆️</span> Import vendors &amp; brands
            </Link>
          </div>
        </div>

        {/* VB S7: stats describe current vendors (product in inventory). */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Current vendors" value={current.length} hint={`${all.length} in the statewide directory`} accent="green" />
          <StatCard label="Brands \u00b7 products" value={`${stats.totalBrands} \u00b7 ${stats.totalProducts}`} hint="across current vendors" accent="muted" />
          <StatCard label="Published" value={publishedCount} hint={`${current.length - publishedCount} drafts \u00b7 ${completeCount} fully complete`} accent="orange" />
          <StatCard
            label="Avg completeness"
            value={`${stats.avgCompleteness}%`}
            hint={achFn ? `current vendors \u00b7 ${stats.missing.ach} missing ACH` : `current vendors \u00b7 ${stats.missing.logo} missing a logo`}
            accent={stats.avgCompleteness >= 70 ? "green" : "gold"}
          />
        </div>

        {/* VB S7: What's missing, one short wide strip. Current vendors by
            default; "Show all vendors" widens it to the whole directory. */}
        {all.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-2 rounded-[var(--admin-radius-lg)] border border-[var(--admin-border)] bg-[var(--admin-surface)] px-4 py-2.5" data-testid="vendors-missing-strip">
            <span className="mr-1 text-xs font-bold text-[var(--admin-text)]">What&apos;s missing</span>
            <span className="mr-2 text-[11px] text-[var(--admin-text-faint)]">{gapsAll ? `all ${all.length} vendors` : `${current.length} current vendors`}</span>
            {gapInsights.length === 0 ? (
              <span className="text-xs text-[var(--admin-accent)]">Nothing missing. Every vendor has its key details filled in.</span>
            ) : (
              gapInsights.map((g) => (
                <span
                  key={g.key}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs ${g.weight >= 3 ? "border-[var(--admin-orange)]/40 text-[var(--admin-orange)]" : "border-white/15 text-[var(--admin-text-muted)]"}`}
                >
                  <span className="font-bold tabular-nums">{g.count}</span>
                  {g.label.replace(/^missing an? /, "no ").replace(/^have no /, "no ")}
                </span>
              ))
            )}
            <Link href={gapsHref(!gapsAll)} className="ml-auto text-xs text-[var(--admin-text-faint)] underline-offset-2 hover:text-white hover:underline">
              {gapsAll ? "Current vendors only" : "Show all vendors"}
            </Link>
          </div>
        )}

        {all.length === 0 && (
          <EmptyState
            icon="🏷️"
            title="No vendors yet"
            description="Import vendors from a spreadsheet export, or run “npm run seed:vendors:cultivera” to load the statewide Cultivera vendor list."
          />
        )}

        {/* VB S7: filters as one short wide bar: search, scope, status, type, category. */}
        {all.length > 0 && (
          <form className="flex flex-wrap items-center gap-2 rounded-[var(--admin-radius-lg)] border border-[var(--admin-border)] bg-[var(--admin-surface)] px-3 py-2" method="get" data-testid="vendors-filter-bar">
            <div className="min-w-48 flex-1">
              <Input name="q" defaultValue={q ?? ""} placeholder="Search name, DBA, or license\u2026" />
            </div>
            <Select name="scope" defaultValue={scopeResolution.requested === "current" ? "" : scopeResolution.requested} aria-label="Scope">
              <option value="">Current vendors</option>
              <option value="all">All vendors</option>
              <option value="unused">Unused vendors</option>
            </Select>
            <Select name="status" defaultValue={status ?? ""} aria-label="Status">
              <option value="">All statuses</option>
              <option value="draft">Draft</option>
              <option value="published">Published</option>
            </Select>
            {inv.inventoryTypes.length > 0 && (
              <Select name="itype" defaultValue={itype ?? ""} aria-label="Inventory type">
                <option value="">All types</option>
                {inv.inventoryTypes.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </Select>
            )}
            {inv.categories.length > 0 && (
              <Select name="icat" defaultValue={icat ?? ""} aria-label="Inventory category">
                <option value="">All categories</option>
                {inv.categories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </Select>
            )}
            {gapsAll && <input type="hidden" name="gaps" value="all" />}
            <Button type="submit" variant="neutral">Filter</Button>
            {(q || status || scope || active || license || itype || icat) && (
              <Link href="/admin/vendors" className="text-xs text-white/50 underline-offset-2 hover:text-white hover:underline">
                Clear
              </Link>
            )}
          </form>
        )}

        {/* SLICE 79: disclosed fallback — no inventory yet, so the "current
            vendors" default would be empty. Show everyone and say why. */}
        {scopeResolution.fallback && (
          <p className="rounded-[var(--admin-radius)] border border-[var(--admin-gold)]/30 bg-[var(--admin-gold-soft)] px-3 py-2 text-xs text-[var(--admin-gold)]">
            Showing the full statewide directory: no inventory lots have been
            received yet, so there are no “current vendors” to display. Once
            product is received, this page opens on just the vendors you
            actually stock.
          </p>
        )}

        {/* Result count + pagination (top) */}
        {filtered.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-white/50">
            <span>
              Showing <span className="font-semibold text-white">{start + 1}–{Math.min(start + PAGE_SIZE, filtered.length)}</span> of{" "}
              <span className="font-semibold text-white">{filtered.length}</span> vendor{filtered.length === 1 ? "" : "s"}
            </span>
            {totalPages > 1 && (
              <span className="flex items-center gap-2">
                {safePage > 1 ? (
                  <Link href={pageHref(safePage - 1)} className="rounded border border-white/15 px-2 py-1 hover:bg-white/10">← Prev</Link>
                ) : (
                  <span className="rounded border border-white/5 px-2 py-1 text-white/20">← Prev</span>
                )}
                <span>Page {safePage} / {totalPages}</span>
                {safePage < totalPages ? (
                  <Link href={pageHref(safePage + 1)} className="rounded border border-white/15 px-2 py-1 hover:bg-white/10">Next →</Link>
                ) : (
                  <span className="rounded border border-white/5 px-2 py-1 text-white/20">Next →</span>
                )}
              </span>
            )}
          </div>
        )}

        {/* Grid */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((v) => {
            const logo = logos.get(v.id);
            const completeness = vendorCompleteness(v, Boolean(logo), achFn?.(v.id));
            const mine = inv.vendorIds.has(v.id);
            return (
              <Link
                key={v.id}
                href={vendorDetailHref(v.id, listParams)}
                className="admin-card-interactive group flex flex-col gap-3 rounded-[var(--admin-radius-lg)] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/10 bg-black">
                    {logo ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img loading="lazy" decoding="async" src={logo} alt="" className="h-full w-full object-contain" />
                    ) : (
                      <span className="text-lg font-bold text-white/30">{v.display_name.charAt(0)}</span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-white group-hover:text-[var(--admin-accent)]">{v.display_name}</p>
                    <p className="truncate text-xs text-white/40">
                      {v.license_number ? `Lic ${v.license_number} · ` : ""}
                      {v.brand_count} brand{v.brand_count === 1 ? "" : "s"} · {v.product_count} on hand
                    </p>
                  </div>
                  <span className="flex flex-col items-end gap-1">
                    {mine && (
                      <span className="rounded bg-[var(--admin-accent)]/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[var(--admin-accent)]">Mine</span>
                    )}
                    <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${v.status === "published" ? "bg-[var(--admin-accent)]/15 text-[var(--admin-accent)]" : "bg-white/10 text-white/50"}`}>
                      {v.status}
                    </span>
                  </span>
                </div>
                <CompletenessMeter result={completeness} variant="compact" />
                {completeness.nextUp && (
                  <p className="text-[10px] text-white/40">
                    Next: add {completeness.nextUp.label.toLowerCase()}
                  </p>
                )}
              </Link>
            );
          })}
        </div>

        {filtered.length === 0 && all.length > 0 && (
          <p className="text-sm text-white/50">
            No vendors match your filter.{scopeResolution.effective === "current" ? " (Scope is “Current vendors” — switch it to “All vendors” to search the whole statewide directory.)" : ""}
          </p>
        )}

        {/* Pagination (bottom) */}
        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-2 text-xs text-white/50">
            {safePage > 1 ? (
              <Link href={pageHref(safePage - 1)} className="rounded border border-white/15 px-2 py-1 hover:bg-white/10">← Prev</Link>
            ) : (
              <span className="rounded border border-white/5 px-2 py-1 text-white/20">← Prev</span>
            )}
            <span>Page {safePage} / {totalPages}</span>
            {safePage < totalPages ? (
              <Link href={pageHref(safePage + 1)} className="rounded border border-white/15 px-2 py-1 hover:bg-white/10">Next →</Link>
            ) : (
              <span className="rounded border border-white/5 px-2 py-1 text-white/20">Next →</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
