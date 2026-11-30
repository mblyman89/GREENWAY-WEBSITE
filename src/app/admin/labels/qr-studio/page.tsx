/**
 * /admin/labels/qr-studio - D290 QR Label Studio, the label printing command
 * center. Owner: "I want to be able to create my own qr codes ... a bunch of
 * different styles; dots, stars, diamonds, pot leafs ... place my logo in the
 * middle or behind the qr code ... rotate [each text] ... give me a label
 * printing command center with tons of options available."
 *
 * Everything runs in the browser (designs are saved locally / exported as
 * files); printing reuses the D289 direct-to-Brother path and the browser
 * dialog. Gated like the other label tools (inventory.manage).
 */
import Link from "next/link";
import { requirePermission } from "@/lib/auth/session";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { Breadcrumbs, HelpPanel } from "@/components/admin/ux";
import { QrStudio } from "@/components/admin/labels/qr-studio/QrStudio";

export const dynamic = "force-dynamic";

export default async function QrStudioPage() {
  await requirePermission("inventory.manage");
  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="QR Label Studio"
        subtitle="Design your own QR codes and labels: styles, logos, rotated and curved text, batches, and a live scan check, printed straight to the Brother."
        breadcrumbs={<Breadcrumbs items={[{ label: "Equipment", href: "/admin/equipment?tab=label-printer" }, { label: "QR Label Studio" }]} />}
        action={
          <Link href="/admin/equipment?tab=label-printer" className="text-xs text-[var(--admin-text-muted)] underline hover:text-[var(--admin-accent)]">
            Label printer settings
          </Link>
        }
      />
      <HelpPanel
        id="qr-label-studio"
        title="How to make a QR label"
        steps={[
          "Start: pick a layout (QR + caption, side text, round seal, numbered tags...).",
          "Click the QR: choose what it opens, then a look (dots, stars, diamonds, pot leaves, hearts...). Add your logo in the middle or behind the code.",
          "Click any text to change it. Drag the round handle to rotate it, use the 0/90/180/270 buttons, or bend it on an arc.",
          "Watch the Checks box: every QR is test-read from the exact printer dots. Aim for Excellent or Good.",
          "Print straight to the Brother, or download a PNG/SVG. Save the design to reuse it.",
        ]}
      />
      <QrStudio />
    </div>
  );
}
