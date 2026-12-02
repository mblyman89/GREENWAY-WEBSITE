import { requirePermission } from "@/lib/auth/session";
import { isAdminRole } from "@/lib/auth/roles";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { Breadcrumbs, HelpPanel } from "@/components/admin/ux";
import { Button } from "@/components/admin/ui/Button";
import { loadBrandFrame } from "@/lib/cms/newsletter-frame-server";
import { renderOptsFor } from "@/lib/cms/newsletter-canvas-server";
import { BrandFrameEditor } from "@/components/admin/newsletter/BrandFrameEditor";
import { NewsletterTabs } from "@/components/admin/newsletter/NewsletterTabs";
import { listMedia, publicUrlForKey } from "@/lib/media/store";
import type { MediaChoice } from "@/components/admin/ContentImageField";
import { getContentBlock } from "@/lib/cms/content-store";
import { BRAND_COLOR_TOKENS, BRAND_KIT_BLOCK, parseBrandKit } from "@/lib/brand/brand-kit-core";

export const dynamic = "force-dynamic";

/**
 * D243 E-1 (SOP-22 G-121): Newsletter > Brand frame. The same header and
 * footer on every newsletter; only the owner or an admin can change it.
 */
export default async function NewsletterFramePage() {
  const session = await requirePermission("blog.manage");
  const [frame, assets, kit] = await Promise.all([
    loadBrandFrame(),
    listMedia({ status: "published", limit: 200 }).catch(() => []),
    getContentBlock(BRAND_KIT_BLOCK).catch(() => null),
  ]);
  // D298: the website's brand colours (Branding > Brand kit) as one-click swatches.
  const kitColors = parseBrandKit((kit as { published_value?: string | null } | null)?.published_value).colors;
  const brandColors = BRAND_COLOR_TOKENS.map((t) => ({ label: t.label, hex: kitColors[t.key] || t.def }));
  // D297: pictures for the header/footer backgrounds.
  const mediaChoices: MediaChoice[] = assets
    .filter((a) => (a.mime_type ?? "").startsWith("image/"))
    .map((a) => ({ id: a.id, url: publicUrlForKey(a.storage_key) ?? a.public_url ?? "", title: a.title ?? a.filename ?? "Image", usageType: a.usage_type ?? null, mimeType: a.mime_type ?? null }))
    .filter((m) => m.url);
  const canEdit = isAdminRole(session.profile.role);
  return (
    <div>
      <AdminPageHeader
        title="Newsletter header & footer"
        subtitle="The header and footer every newsletter shares. You design the middle in the Studio tab."
        breadcrumbs={<Breadcrumbs items={[{ label: "Newsletter Studio", href: "/admin/newsletter" }, { label: "Header & footer" }]} />}
        action={<Button href="/admin/newsletter" variant="neutral">Back to the Studio</Button>}
        help={
          <HelpPanel
            id="newsletter-frame"
            title="How the brand frame works"
            steps={[
              "Every newsletter opens with this header (logo, title, tagline, issue number and date) and ends with this footer (social icons, address, hours, phone, 21+ badge, your note).",
              "Pick a style: Classic (logo centred), Bold (a colour band), Minimal (logo left, date right) or My design: your own header built from text boxes you drag, resize and style (font, size, colour, line and letter spacing).",
              "My design (header or footer): any font from the library or your uploaded fonts, weights from Thin to Black, Extra thickness, **two stars** around words to make just those words heavy, and a Line you can place right under words. Brand-kit colour dots sit next to every colour picker.",
              "Add a picture or colour behind the header and the footer, with a tint so the words stay readable. Set the spacing between lines and around the text with the sliders.",
              "Every footer wording can be changed (address, hours, phone, badge, your note, the unsubscribe words). Leave a box blank to use the store's own details.",
              "The Greenway wordmark switches by itself: white on the dark look, dark ink on the light look. To use your own logo, upload a PNG for dark emails and, if you like, a second one for light emails.",
              "Issue numbers count every newsletter made in the app. If you sent some before the app, put that number in Issues before the app.",
              "The four required warnings and the unsubscribe link are always printed, whatever you switch off.",
              "Only the owner or an admin can change the frame. Everyone who writes newsletters sees it in the canvas preview.",
              "Press Save frame. Drafts, test emails, the web copy and every send use the new frame straight away.",
            ]}
          />
        }
      />
      <NewsletterTabs active="frame" />
      <div className="px-5 py-6 sm:px-8">
        {/* D292: "it should have warnings and such explaining the necessity for consistency". */}
        <div role="note" className="mb-4 rounded-[var(--admin-radius-sm)] border border-[var(--admin-gold)] bg-[var(--admin-surface)] p-4 text-sm">
          <p className="font-semibold text-[var(--admin-gold)]">⚠ Change this only for a long-lasting change</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-[var(--admin-text-muted)]">
            <li>This header and footer go on <b>every</b> newsletter: drafts, tests, the web copy and every send from now on.</li>
            <li>Members learn to recognise the same top and bottom each week. Changing it often makes the email look unfamiliar, and unfamiliar emails get marked as spam more.</li>
            <li>For a one-week look (a holiday, a sale, a vendor day), design it in the Studio tab instead. That only changes that one newsletter.</li>
            <li>The four required warnings, the 21+ notice and the unsubscribe link are always printed. You can&apos;t remove them.</li>
            <li>Good reasons to change it: a new logo, a new address, phone or hours, or a new social account.</li>
          </ul>
        </div>
        <BrandFrameEditor initial={frame} renderOpts={renderOptsFor(null, null, { frame, issue: { number: 1, date: "" } })} canEdit={canEdit} mediaChoices={mediaChoices} brandColors={brandColors} />
      </div>
    </div>
  );
}
