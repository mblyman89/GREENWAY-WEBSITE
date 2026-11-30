import { requirePermission } from "@/lib/auth/session";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { Breadcrumbs, HelpPanel } from "@/components/admin/ux";
import { Button } from "@/components/admin/ui/Button";
import { Input } from "@/components/admin/ui/Field";
import { listMedia, publicUrlForKey } from "@/lib/media/store";
import { starterCanvas } from "@/lib/cms/newsletter-canvas-core";
import { getCanvasPost, loadCanvas, renderOptsFor } from "@/lib/cms/newsletter-canvas-server";
import { frameContextFor } from "@/lib/cms/newsletter-frame-server";
import { listSendableNewsletters } from "@/lib/cms/newsletter-send-store";
import type { MediaChoice } from "@/components/admin/ContentImageField";
import { NewsletterStudio } from "@/components/admin/newsletter/NewsletterStudio";
import { NewsletterTabs } from "@/components/admin/newsletter/NewsletterTabs";
import { createCanvasNewsletterAction } from "./canvas/actions";

/**
 * D292 Newsletter Studio (owner: "it should open up directly to the editor,
 * the newsletter send center page should be a tab on the editor page"). The
 * Send Center now lives at /admin/newsletter/send.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export default async function NewsletterStudioPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  await requirePermission("blog.manage");
  const sp = await searchParams;
  const header = (
    <AdminPageHeader
      title="Newsletter Studio"
      subtitle="Design the newsletter like Print Studio, with moving GIFs, smoke and fog. Then test it and send it from the Send Center tab."
      breadcrumbs={<Breadcrumbs items={[{ label: "Marketing" }, { label: "Newsletter Studio" }]} />}
      action={
        <form action={createCanvasNewsletterAction} className="flex items-center gap-2">
          <Input name="title" placeholder="New newsletter title" className="w-48" aria-label="New newsletter title" />
          <Button type="submit" variant="confirm">New newsletter</Button>
        </form>
      }
      help={
        <HelpPanel
          id="newsletter-studio"
          title="How Newsletter Studio works"
          steps={[
            "It works like Print Studio. Each section of the newsletter is one design (like one page of a flyer). Pick a section with the numbered buttons; + Blank section adds one, ⧉ Duplicate copies it, ◀ ▶ move it, Delete section removes it.",
            "Design it with the full studio: words, fonts, shapes, icons, pictures, layers, Smoke & fog, entrances, the intro curtain and animations.",
            "Email can't run live effects, so each section goes out as a picture. Make picture (still) makes a sharp picture. Make it move (GIF) films the section for 3, 5 or 8 seconds and makes a looping GIF. Outlook for Windows only shows the first frame, which is the finished design.",
            "Press Save newsletter. Your work is also kept in this browser until you save.",
            "The shared header and footer are added to every newsletter by themselves. Change them only for a long-lasting change, in the Header & footer tab.",
            "Send yourself a test, then open the Send Center tab to get it approved and sent.",
          ]}
        />
      }
    />
  );
  if (!isSupabaseServiceConfigured) {
    return (
      <div>
        {header}
        <p className="px-5 py-6 text-sm text-[var(--admin-gold)]">The database isn&apos;t set up yet, so the studio can&apos;t open.</p>
      </div>
    );
  }
  const list = await listSendableNewsletters().catch(() => []);
  const issues = list.map((n) => ({ id: n.id, title: n.title, status: n.status }));
  const id = sp.id && list.some((n) => n.id === sp.id) ? sp.id : (list.find((n) => n.status !== "archived")?.id ?? list[0]?.id ?? null);
  const post = id ? await getCanvasPost(id) : null;
  if (!post || post.kind !== "newsletter") {
    return (
      <div>
        {header}
        <NewsletterTabs active="studio" />
        <p className="px-5 py-6 text-sm text-[var(--admin-text-muted)]">No newsletters yet. Type a title above and press New newsletter.</p>
      </div>
    );
  }
  const [saved, assets, frameCtx] = await Promise.all([loadCanvas(post.id), listMedia({ status: "published", limit: 200 }).catch(() => []), frameContextFor(post.id)]);
  const mediaChoices: MediaChoice[] = assets
    .filter((a) => /^image\//.test(a.mime_type ?? ""))
    .map((a) => ({ id: a.id, url: publicUrlForKey(a.storage_key) ?? a.public_url ?? "", title: a.title ?? a.filename ?? "Image", usageType: a.usage_type ?? null, mimeType: a.mime_type ?? null }))
    .filter((m) => m.url);
  return (
    <div>
      {header}
      <NewsletterTabs active="studio" id={post.id} />
      <div className="px-3 py-5 sm:px-4">
        <NewsletterStudio key={post.id} postId={post.id} postTitle={post.title} initial={saved ?? starterCanvas(post.title)} renderOpts={renderOptsFor(post, null, frameCtx)} mediaChoices={mediaChoices} issues={issues} />
      </div>
    </div>
  );
}
