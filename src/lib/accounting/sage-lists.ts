import "server-only";
/**
 * src/lib/accounting/sage-lists.ts  (UX2) — server side of the Sage employee / vendor list import.
 * Reads the newest uploaded list (tab 2), matches it (sage-lists-core) and applies only the rows
 * Michael ticked. The match is recomputed on save, never trusted from the form.
 */
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { latestUploadText } from "@/lib/accounting/sage-helper";
import { listActiveEmployees, listVendorPicks } from "@/lib/accounting/sage-bridge";
import { parseSageList, matchSageList, type Proposal } from "@/lib/accounting/sage-lists-core";

export type ListPreview = { fileName: string; at: string; proposals: Proposal[]; warnings: string[] } | null;

export async function previewSageList(kind: "employee" | "vendor"): Promise<ListPreview> {
  const up = await latestUploadText(kind === "employee" ? "employee_list" : "vendor_list");
  if (!up) return null;
  const p = parseSageList(kind, up.text);
  const existing =
    kind === "employee"
      ? (await listActiveEmployees()).map((e) => ({ id: e.id, name: e.full_name, sageId: e.sage_employee_id }))
      : (await listVendorPicks()).map((v) => ({ id: v.id, name: v.display_name, sageId: v.sage_vendor_id }));
  return { fileName: up.fileName, at: up.at, proposals: matchSageList(kind, p.rows, existing), warnings: p.warnings };
}

/** Sage vendor ID style: 01- cannabis (never auto-created; add those in Vendors), 03- business, else non-cannabis. */
export const vendorKindFor = (sageId: string): "cannabis" | "business" | "non_cannabis" =>
  /^01-/.test(sageId) ? "cannabis" : /^03-/.test(sageId) ? "business" : "non_cannabis";

export async function applySageList(kind: "employee" | "vendor", picked: Set<string>): Promise<{ linked: number; created: number; skipped: number; error?: string }> {
  const prev = await previewSageList(kind);
  if (!prev) return { linked: 0, created: 0, skipped: 0, error: "Upload the Sage list on tab 2 first." };
  const admin = createSupabaseAdminClient();
  let linked = 0, created = 0, skipped = 0;
  for (const p of prev.proposals) {
    if (!picked.has(p.sage.id)) continue;
    const sageId = p.sage.id.trim();
    if (sageId.length > 20 || sageId.includes('"')) { skipped++; continue; }
    if ((p.status === "match" || p.status === "conflict") && p.matchId) {
      if (kind === "employee") {
        const { error } = await admin.from("employees").update({ sage_employee_id: sageId }).eq("id", p.matchId);
        if (error) return { linked, created, skipped, error: error.message };
      } else {
        const { error } = await admin.from("vendors").update({ sage_vendor_id: sageId }).eq("id", p.matchId);
        if (error) return { linked, created, skipped, error: error.message };
      }
      linked++;
    } else if (p.status === "new" && kind === "vendor" && vendorKindFor(sageId) !== "cannabis" && !p.sage.inactive) {
      const slug = `${p.sage.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${Date.now().toString(36)}${created}`;
      const { error } = await admin
        .from("vendors")
        .insert({ display_name: p.sage.name, slug, status: "draft", vendor_kind: vendorKindFor(sageId), sage_vendor_id: sageId });
      if (error) return { linked, created, skipped, error: error.message };
      created++;
    } else skipped++;
  }
  return { linked, created, skipped };
}
