import { Breadcrumbs } from "@/components/site/Breadcrumbs";
import { Footer } from "@/components/site/Footer";
import { Header } from "@/components/site/Header";
import { SiteBackground } from "@/components/site/SiteBackground";
import { VendorDirectory } from "@/components/vendors/VendorDirectory";
import { pageMetadata } from "@/lib/seo/seo";
import { withSeoOverride } from "@/lib/seo/seo-entries-server";
import { getContentValues, isPreviewActive } from "@/lib/cms/render-content";
import { getPageBanners } from "@/lib/cms/page-sections-store";
import { buildBrandDirectory, enrichBrandDirectory } from "@/lib/menu/brand-directory-core";
import { loadLiveMenuAllCached } from "@/lib/pos/live-menu";
import { listPublicBrandProfiles, listPublicVendorProfiles } from "@/lib/vendors/store";
import {
  resolveVendorChannels,
  VENDOR_EDITABLE_CONTENT_KEYS,
  VENDOR_OUTREACH_SUBJECT,
  VENDOR_OUTREACH_SUBJECT_KEY,
} from "@/lib/vendors/vendor-relations-core";
import { parseVendorCenter, VENDOR_CENTER_BLOCK } from "@/lib/vendors/vendor-center-core";

const baseMetadata = pageMetadata({
  title: "Vendors & Partners — Washington Cannabis Brands",
  description:
    "Meet the licensed Washington cannabis producers and processors stocking Greenway Marijuana shelves in Port Orchard — and learn how to become a vendor partner.",
  path: "/vendor-delivery",
});

// R46-S2: the SEO Editor (/admin/content/seo) can override title, description,
// canonical, no-index and share image; the values above are the defaults.
export async function generateMetadata() {
  return withSeoOverride(baseMetadata, "/vendor-delivery");
}

export default async function VendorDeliveryPage() {
  const [copy, preview, banners, menuItems, profiles, brandProfiles] = await Promise.all([
    // SLICE 99: the outreach paragraph joins the heading as editable copy.
    // SLICE 114: also fetch the editable outreach subject + the five channel
    // cards' title/blurb/email/subject so Michael can set them manually.
    getContentValues([
      "vendors.outreach.heading",
      "vendors.outreach.body",
      ...VENDOR_EDITABLE_CONTENT_KEYS,
      VENDOR_CENTER_BLOCK,
    ]),
    isPreviewActive(),
    getPageBanners("vendors", ["vendors.grow", "vendors.brands"]),
    loadLiveMenuAllCached(),
    listPublicVendorProfiles(),
    listPublicBrandProfiles(),
  ]);

  // SLICE 48: vendor directory is now derived live from the menu instead of
  // the retired static vendors.json snapshot. buildVendorDirectory skips
  // hidden items itself, so we hand it the full menu.
  // SLICE 97: fold in the back-office vendor profiles (uploaded logo +
  // about/mission copy) so a logo saved on the vendor detail page shows here.
  // VB S5 (owner R12/R13): one card per BRAND as the product card shows it
  // (brand, else the vendor is the brand). Logo: brand logo, then vendor logo.
  const vendors = enrichBrandDirectory(buildBrandDirectory(menuItems), brandProfiles, profiles);

  // SLICE 114: overlay any published channel edits onto the byte-identical
  // defaults (blank edits fall back), and resolve the outreach subject.
  const channels = resolveVendorChannels(copy);
  const outreachSubject =
    (copy[VENDOR_OUTREACH_SUBJECT_KEY] ?? "").trim() || VENDOR_OUTREACH_SUBJECT;

  return (
    <main id="top" className="min-h-screen text-white">
      <SiteBackground />
      <Header />
      <Breadcrumbs items={[{ label: "Vendors & Partners" }]} />
      <VendorDirectory
        vendors={vendors}
        content={{
          heading: copy["vendors.outreach.heading"],
          body: copy["vendors.outreach.body"],
          editable: preview,
          grow: banners.byKey["vendors.grow"],
          brands: banners.byKey["vendors.brands"],
          extraSections: banners.extras,
          channels,
          outreachSubject,
          // R64: the owner-built center section (blank → the fields above).
          center: parseVendorCenter(copy[VENDOR_CENTER_BLOCK]),
        }}
      />
      <Footer />
    </main>
  );
}
