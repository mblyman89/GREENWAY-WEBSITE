import Link from "next/link";
import { requirePermission } from "@/lib/auth/session";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { Breadcrumbs } from "@/components/admin/ux";
import { Button } from "@/components/admin/ui";
import {
  findRebuiltByNumber,
  previewMissingLines,
  previewMissingLinesRollback,
  readTarget,
  type MissingLinesPreview,
} from "@/lib/inventory/cultivera-missing-lines-store";
import { isSafeManifestId, isSha256, missingLinesHref, payloadBarcodes, type MissingLinesTarget, type RollbackPlan } from "@/lib/inventory/cultivera-missing-lines-core";
import { applyMissingLinesAction, loadMissingLinesDocAction, rollbackMissingLinesAction } from "./actions";

/**
 * CV-ML - Add the lines Cultivera's POS export never had onto a rebuilt Cultivera manifest, from the
 * vendor's own WCIA transfer document. Preview first (writes nothing); Apply re-plans on the server
 * and refuses unless it is the exact plan shown here.
 */
export const dynamic = "force-dynamic";

type SP = { manifest?: string; number?: string; doc?: string; src?: string; done?: string; error?: string };

const money = (cents: number | null) => (cents == null ? "-" : `$${(cents / 100).toFixed(2)}`);

const OUTCOME_COPY: Record<string, string> = {
  add: "Will be added",
  on_manifest: "Already here",
  elsewhere: "On another manifest",
  refused: "Cannot add",
};

export default async function MissingLinesPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requirePermission("inventory.manage");
  const sp = await searchParams;
  const manifestId = sp.manifest && isSafeManifestId(sp.manifest) ? sp.manifest : "";
  const sha = sp.doc && isSha256(sp.doc) ? sp.doc : "";
  const src = sp.src && /^https:\/\//.test(sp.src) ? sp.src : "";

  let matches: Awaited<ReturnType<typeof findRebuiltByNumber>> = [];
  let target: MissingLinesTarget | null = null;
  let preview: MissingLinesPreview | null = null;
  let rollback: RollbackPlan | null = null;
  let readError: string | null = null;
  if (isSupabaseServiceConfigured) {
    const admin = createSupabaseAdminClient();
    try {
      if (!manifestId && sp.number) matches = await findRebuiltByNumber(admin, sp.number);
      if (manifestId) {
        target = await readTarget(admin, manifestId);
        if (sha) preview = await previewMissingLines(admin, manifestId, sha, { docUrl: src || null });
        if (payloadBarcodes(target.raw_payload, "added_barcodes").length > 0) rollback = (await previewMissingLinesRollback(admin, manifestId)).plan;
      }
    } catch (e) {
      readError = e instanceof Error ? e.message : String(e);
    }
  }
  const plan = preview?.plan ?? null;

  return (
    <div>
      <AdminPageHeader
        title="Add lines Cultivera left out"
        subtitle="A delivery whose rebuilt manifest is missing lines: add them from the vendor's own transfer document, under the barcodes CCRS already holds."
        breadcrumbs={<Breadcrumbs items={[{ label: "Menu Imports", href: "/admin/menu-imports" }, { label: "Add missing lines" }]} />}
      />
      <div className="space-y-6 px-5 py-6 sm:px-8">
        {sp.error && <div className="rounded-lg border border-[var(--admin-danger)]/40 bg-[var(--admin-danger-soft)] px-4 py-3 text-sm text-[var(--admin-danger)]" data-testid="ml-error">{sp.error}</div>}
        {sp.done && <div className="rounded-lg border border-[var(--admin-accent)]/40 bg-[var(--admin-accent-soft)] px-4 py-3 text-sm text-[var(--admin-accent)]" data-testid="ml-done">{sp.done}</div>}
        {readError && <div className="rounded-lg border border-[var(--admin-danger)]/40 bg-[var(--admin-danger-soft)] px-4 py-3 text-sm text-[var(--admin-danger)]" data-testid="ml-read-error">{readError}</div>}

        <details className="rounded-xl border border-white/10 bg-[#0a0a0a] p-5" open={!manifestId} data-testid="ml-help">
          <summary className="cursor-pointer text-sm font-semibold text-white">How this works (read once)</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-white/60">
            <li>Cultivera&apos;s POS export left some delivery lines out. CCRS already holds those lots (Cultivera filed them), but we had no lot to sell.</li>
            <li>Each added lot uses the vendor&apos;s barcode byte for byte, so the next CCRS upload is an <b>Update</b> of what CCRS holds, under the product name CCRS already has. No new CCRS id and no transfer row is ever made.</li>
            <li>Quantities come from the vendor&apos;s document. Fix any count afterwards from the lot page (an adjustment, as usual).</li>
            <li>It refuses (never guesses) when a barcode already has a lot, CCRS does not hold it, the document is for another manifest or license, a lab result failed, or anything changed since the preview.</li>
            <li><b>Undo:</b> &quot;Remove the added lots&quot; below removes only an added lot nothing has touched (not sold, counted, adjusted or filed).</li>
          </ul>
        </details>

        {!isSupabaseServiceConfigured && <p className="text-sm text-[var(--admin-gold)]">Supabase is not configured.</p>}

        <section className="rounded-xl border border-white/10 bg-[#0a0a0a] p-5" data-testid="ml-pick">
          <h2 className="text-sm font-semibold text-white">1. Which delivery?</h2>
          <form method="get" action="/admin/menu-imports/missing-lines" className="mt-3 flex flex-wrap items-end gap-3">
            <label className="text-xs text-white/60">
              Manifest number (as printed)
              <input name="number" defaultValue={sp.number ?? target?.manifest_number ?? ""} className="mt-1 block w-72 rounded border border-white/20 bg-black px-2 py-1 text-sm text-white" />
            </label>
            <Button type="submit" variant="neutral">Find</Button>
          </form>
          {!manifestId && sp.number && matches.length === 0 && !readError && <p className="mt-3 text-sm text-[var(--admin-gold)]">No rebuilt Cultivera manifest has that number.</p>}
          {matches.length > 0 && (
            <ul className="mt-3 space-y-1 text-sm">
              {matches.map((m) => (
                <li key={m.id}>
                  <Link className="font-semibold text-[var(--admin-accent)] hover:underline" href={missingLinesHref(m.id)}>
                    {m.manifest_number} - {m.vendor_label ?? "vendor?"} - accepted {m.accepted_at?.slice(0, 10) ?? "?"}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {target && (
            <p className="mt-3 text-sm text-white/80" data-testid="ml-target">
              Manifest <b>{target.manifest_number}</b> from <b>{target.vendor_label ?? "?"}</b>: {payloadBarcodes(target.raw_payload, "barcodes").length} line(s) from Cultivera&apos;s export
              {payloadBarcodes(target.raw_payload, "added_barcodes").length > 0 ? `, ${payloadBarcodes(target.raw_payload, "added_barcodes").length} added from the vendor's document` : ""}.{" "}
              <Link className="text-[var(--admin-accent)] hover:underline" href={`/admin/inventory/intake/${target.id}`}>Open the manifest</Link>
            </p>
          )}
        </section>

        {target && (
          <section className="rounded-xl border border-white/10 bg-[#0a0a0a] p-5" data-testid="ml-doc">
            <h2 className="text-sm font-semibold text-white">2. The vendor&apos;s transfer document</h2>
            <form action={loadMissingLinesDocAction} className="mt-3 space-y-3">
              <input type="hidden" name="manifestId" value={target.id} />
              <label className="block text-xs text-white/60">
                WCIA transfer link (the .json one from the vendor&apos;s email)
                <input name="docUrl" defaultValue={src} className="mt-1 block w-full rounded border border-white/20 bg-black px-2 py-1 text-sm text-white" placeholder="https://..." />
              </label>
              <label className="block text-xs text-white/60">
                ...or paste the JSON itself
                <textarea name="docJson" rows={3} className="mt-1 block w-full rounded border border-white/20 bg-black px-2 py-1 font-mono text-xs text-white" />
              </label>
              <Button type="submit" variant="primary">Preview the lines</Button>
            </form>
            <p className="mt-2 text-xs text-white/50">Preview writes nothing. The document is kept (privately) so Apply uses exactly what you previewed.</p>
          </section>
        )}

        {target && plan && preview && (
          <section className="rounded-xl border border-white/10 bg-[#0a0a0a] p-5" data-testid="ml-preview" data-ok={plan.ok ? "1" : "0"}>
            <h2 className="text-sm font-semibold text-white">3. What would happen</h2>
            <p className="mt-2 text-sm text-white/80">
              Document {plan.doc.manifestNumber ?? "?"} from {plan.doc.vendorLabel ?? "?"} ({plan.doc.vendorLicense ?? "?"}) to {plan.doc.toLicense ?? "?"}: {plan.doc.lines} line(s).{" "}
              <b>{plan.summary.add}</b> to add ({plan.summary.addUnits} units, {money(plan.summary.addCostCents)} at cost), {plan.summary.onManifest} already here
              {plan.receivedOn ? `, received ${plan.receivedOn}` : ""}.
            </p>
            {plan.refusals.length > 0 && (
              <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-[var(--admin-danger)]" data-testid="ml-refusals">
                {plan.refusals.map((r) => <li key={r}>{r}</li>)}
              </ul>
            )}
            {plan.warnings.length > 0 && (
              <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-[var(--admin-gold)]" data-testid="ml-warnings">
                {plan.warnings.map((w) => <li key={w}>{w}</li>)}
              </ul>
            )}
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs text-white/80">
                <thead className="text-white/50">
                  <tr>
                    <th className="py-1 pr-3">Barcode</th>
                    <th className="py-1 pr-3">Product</th>
                    <th className="py-1 pr-3 text-right">Qty</th>
                    <th className="py-1 pr-3 text-right">Unit cost</th>
                    <th className="py-1 pr-3">Expires</th>
                    <th className="py-1 pr-3">Lab</th>
                    <th className="py-1 pr-3">CCRS holds</th>
                    <th className="py-1 pr-3">Outcome</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.lines.map((l) => (
                    <tr key={l.barcode + l.product} className="border-t border-white/10 align-top" data-outcome={l.outcome}>
                      <td className="py-1 pr-3 font-mono">{l.barcode}</td>
                      <td className="py-1 pr-3">{l.product}{l.strain ? ` (${l.strain})` : ""}</td>
                      <td className="py-1 pr-3 text-right">{l.qty} {l.unit}{l.oursReceived != null && l.oursReceived !== l.qty ? ` (ours ${l.oursReceived})` : ""}</td>
                      <td className="py-1 pr-3 text-right">{money(l.unitCostCents)}</td>
                      <td className="py-1 pr-3">{l.expiresOn ?? "-"}</td>
                      <td className="py-1 pr-3">{l.labId ?? "-"}{l.labPassed === false ? " FAILED" : ""}</td>
                      <td className="py-1 pr-3">{l.ccrs ? `${l.ccrs.name ?? l.ccrs.product ?? "?"} (${l.ccrs.state})` : "not held"}</td>
                      <td className="py-1 pr-3">{OUTCOME_COPY[l.outcome] ?? l.outcome}{l.why ? ` - ${l.why}` : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {plan.ok && plan.inserts.length > 0 && (
              <form action={applyMissingLinesAction} className="mt-4 space-y-3" data-testid="ml-apply">
                <input type="hidden" name="manifestId" value={target.id} />
                <input type="hidden" name="doc" value={preview.sha} />
                <input type="hidden" name="digest" value={preview.digest} />
                <input type="hidden" name="src" value={src} />
                <label className="flex items-start gap-2 text-sm text-white/80">
                  <input type="checkbox" name="attest" value="1" className="mt-1" />
                  <span>I checked these {plan.summary.add} line(s) against the vendor&apos;s manifest and invoice. Add them as lots on this manifest.</span>
                </label>
                <Button type="submit" variant="confirm">Add {plan.summary.add} lot(s)</Button>
              </form>
            )}
          </section>
        )}

        {target && rollback && (
          <section className="rounded-xl border border-white/10 bg-[#0a0a0a] p-5" data-testid="ml-rollback">
            <h2 className="text-sm font-semibold text-white">Undo: remove the added lots</h2>
            <p className="mt-2 text-sm text-white/80">
              {rollback.remove.length} added lot(s) can be removed{rollback.kept.length ? `; ${rollback.kept.length} must stay` : ""}.
            </p>
            {rollback.kept.length > 0 && (
              <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-white/60">
                {rollback.kept.map((k) => <li key={k.barcode}><span className="font-mono">{k.barcode}</span>: {k.why}</li>)}
              </ul>
            )}
            {rollback.remove.length > 0 && (
              <form action={rollbackMissingLinesAction} className="mt-3 space-y-3">
                <input type="hidden" name="manifestId" value={target.id} />
                <label className="flex items-start gap-2 text-sm text-white/80">
                  <input type="checkbox" name="attest" value="1" className="mt-1" />
                  <span>Remove the {rollback.remove.length} untouched added lot(s).</span>
                </label>
                <Button type="submit" variant="danger">Remove the added lots</Button>
              </form>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
