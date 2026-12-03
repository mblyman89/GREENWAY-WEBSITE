"use server";
/**
 * src/app/admin/inventory/brands/actions.ts  (VB S3)
 *
 * The fixer page's writes. Brands are `inventory.manage` (the owner:
 * "make sure nothing blocks updating and changing brands"). Nothing here
 * changes a lot's VENDOR (that is owner-only, vendors.reassign, S1).
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth/session";
import { recordAudit } from "@/lib/auth/audit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { revalidatePublicMenuSurfaces } from "@/lib/site/public-surfaces";
import { revalidatePromotionSurfaces } from "@/lib/promotions/revalidate-promotions";
import { resolveOrCreateBrand, setVendorDefaultBrand } from "@/lib/inventory/delivery-brand-store";
import { assignBrandToLots, rememberBrandPrefix } from "@/lib/inventory/brand-fixer-store";
import { BRAND_ASSIGN_AUDIT, brandAssignSummary, parseLotSelection } from "@/lib/inventory/brand-assign-core";
import { fixerHref, parseBrandChoice, parseFixerFilter } from "@/lib/inventory/brand-fixer-core";

function back(formData: FormData, extra: { msg?: string; err?: string }): never {
  const f = parseFixerFilter({
    vendor: String(formData.get("f_vendor") ?? ""),
    show: String(formData.get("f_show") ?? ""),
    brand: String(formData.get("f_brand") ?? ""),
    stock: String(formData.get("f_stock") ?? ""),
    q: String(formData.get("f_q") ?? ""),
  });
  redirect(fixerHref({ ...f, ...extra }));
}

function revalidateBrandSurfaces(vendorId: string | null, websiteChanged: boolean) {
  revalidatePath("/admin/inventory");
  revalidatePath("/admin/inventory/brands");
  revalidatePath("/admin/vendors");
  if (vendorId && vendorId !== "none") revalidatePath(`/admin/vendors/${vendorId}`);
  revalidatePath("/vendor-delivery");
  revalidatePromotionSurfaces(); // brand sales match on the brand
  if (websiteChanged) revalidatePublicMenuSurfaces();
}

/** "Move the ticked products to this brand" (existing, new, or no brand). */
export async function assignBrandAction(formData: FormData): Promise<void> {
  const session = await requirePermission("inventory.manage");
  const sel = parseLotSelection(formData.getAll("lot_ids"));
  if (!sel.ok) back(formData, { err: sel.error });
  const choice = parseBrandChoice({ brand_id: formData.get("brand_id"), new_brand: formData.get("new_brand") });
  if (choice.kind === "error") back(formData, { err: choice.error });
  const vendorRaw = String(formData.get("f_vendor") ?? "");
  const vendorId = /^[0-9a-f-]{36}$/i.test(vendorRaw) ? vendorRaw : null;

  let brand: { id: string | null; name: string | null } = { id: null, name: null };
  let note = "";
  if (choice.kind === "existing") {
    if (!isSupabaseServiceConfigured) back(formData, { err: "The database is not configured here." });
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.from("brands").select("id, display_name").eq("id", choice.id).maybeSingle();
    if (error || !data) back(formData, { err: "That brand no longer exists." });
    const b = data as { id: string; display_name: string };
    brand = { id: b.id, name: b.display_name };
  } else if (choice.kind === "new") {
    if (!isSupabaseServiceConfigured) back(formData, { err: "The database is not configured here." });
    const admin = createSupabaseAdminClient();
    const r = await resolveOrCreateBrand(admin, choice.name, vendorId, session.userId);
    if (!r.ok) back(formData, { err: r.reason });
    brand = { id: r.brandId, name: r.name };
    if (r.created) note = ` New brand "${r.name}" added to this vendor.`;
    else note = ` Used the existing brand "${r.name}" (${r.how}).`;
  }

  const outcome = await assignBrandToLots({ lotIds: sel.ids, brand, actorId: session.userId });
  const plan = outcome.plan;
  // Remember the name prefix the suggestion grouped on, so next time it is known.
  const prefix = String(formData.get("prefix") ?? "").trim();
  if (brand.id && prefix && plan && outcome.lotsWritten > 0) await rememberBrandPrefix(brand.id, prefix);

  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    action: BRAND_ASSIGN_AUDIT,
    entityType: "brand",
    entityId: brand.id,
    before: { lotIds: sel.ids.slice(0, 500) },
    after: {
      brand: brand.name,
      vendorId,
      lotsWritten: outcome.lotsWritten,
      draftsWritten: outcome.draftsWritten,
      enrichmentsWritten: outcome.enrichmentsWritten,
      cardsWritten: outcome.cardsWritten,
      cardsSkipped: plan?.cardsSkipped.map((s) => s.id) ?? [],
      prefix: prefix || null,
      errors: outcome.errors,
    },
  });
  revalidateBrandSurfaces(vendorId, outcome.websiteChanged);
  const summary = brandAssignSummary(brand.name, {
    lots: outcome.lotsWritten,
    already: plan?.already ?? 0,
    cards: outcome.cardsWritten.published + outcome.cardsWritten.staged,
    cardsSkipped: plan?.cardsSkipped.length ?? 0,
    drafts: outcome.draftsWritten,
    enrichments: outcome.enrichmentsWritten,
    errors: outcome.errors,
  });
  if (!plan) back(formData, { err: summary });
  back(formData, { msg: summary + note });
}

/** "Add a brand to this vendor" (no products moved). */
export async function addVendorBrandAction(formData: FormData): Promise<void> {
  const session = await requirePermission("inventory.manage");
  const vendorRaw = String(formData.get("f_vendor") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(vendorRaw)) back(formData, { err: "Pick a vendor first." });
  const choice = parseBrandChoice({ new_brand: formData.get("new_brand") });
  if (choice.kind !== "new") back(formData, { err: "Type the new brand's name." });
  if (!isSupabaseServiceConfigured) back(formData, { err: "The database is not configured here." });
  const admin = createSupabaseAdminClient();
  const r = await resolveOrCreateBrand(admin, choice.name, vendorRaw, session.userId);
  if (!r.ok) back(formData, { err: r.reason });
  await recordAudit({ actorId: session.userId, actorEmail: session.email, action: "brand.added_to_vendor", entityType: "brand", entityId: r.brandId, after: { vendorId: vendorRaw, name: r.name, created: r.created, how: r.how } });
  revalidateBrandSurfaces(vendorRaw, false);
  back(formData, { msg: r.created ? `Brand "${r.name}" added to this vendor. Tick products below and move them to it.` : `"${r.name}" already exists (${r.how}); pick it in the brand list.` });
}

/** "Remember as this vendor's default brand" (intake pre-fills it). */
export async function setVendorDefaultBrandAction(formData: FormData): Promise<void> {
  const session = await requirePermission("inventory.manage");
  const vendorRaw = String(formData.get("f_vendor") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(vendorRaw)) back(formData, { err: "Pick a vendor first." });
  const brandRaw = String(formData.get("default_brand_id") ?? "");
  const brandId = /^[0-9a-f-]{36}$/i.test(brandRaw) ? brandRaw : null;
  const r = await setVendorDefaultBrand(vendorRaw, brandId);
  if (!r.ok) back(formData, { err: r.error });
  await recordAudit({ actorId: session.userId, actorEmail: session.email, action: "vendor.default_brand_set", entityType: "vendor", entityId: vendorRaw, after: { brandId } });
  revalidateBrandSurfaces(vendorRaw, false);
  back(formData, { msg: brandId ? "Saved. New deliveries from this vendor start with that brand." : "Cleared the vendor's default brand." });
}
