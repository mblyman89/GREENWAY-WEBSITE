import "server-only";
/**
 * src/lib/accounting/sage-lists.ts  (UX2) — server side of the Sage employee / vendor list import.
 * Reads the newest uploaded list (tab 2), matches it (sage-lists-core) and applies only the rows
 * Michael ticked. The match is recomputed on save, never trusted from the form.
 */
import { mustRead } from "@/lib/supabase/must-read";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { latestUploadText } from "@/lib/accounting/sage-helper";
import { listActiveEmployees, listVendorPicks } from "@/lib/accounting/sage-bridge";
import { parseSageList, matchSageList, type Proposal } from "@/lib/accounting/sage-lists-core";
import { isGroup3Plus, vendorDetailsFromList, vendorPatch } from "@/lib/accounting/sage-profile-core";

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

/**
 * Sage vendor ID style: 01- cannabis (never auto-created; add those in Vendors), 02- non-cannabis product
 * vendors (glass, accessories), 03- and above business vendors (expense, COGS, tax, property, bank/personal).
 * SP1: 04-08 were non-cannabis before; they are not product vendors, so they are business.
 */
export const vendorKindFor = (sageId: string): "cannabis" | "business" | "non_cannabis" =>
  /^01-/.test(sageId) ? "cannabis" : isGroup3Plus(sageId) ? "business" : "non_cannabis";

export async function applySageList(kind: "employee" | "vendor", picked: Set<string>): Promise<{ linked: number; created: number; skipped: number; error?: string }> {
  const prev = await previewSageList(kind);
  const details = kind === "vendor" ? vendorDetailsFromList((await latestUploadText("vendor_list"))?.text ?? "") : new Map();
  if (!prev) return { linked: 0, created: 0, skipped: 0, error: "Upload the Sage list on tab 2 first." };
  const admin = createSupabaseAdminClient();
  let linked = 0, created = 0, skipped = 0;
  const inserts: Record<string, string>[] = [];
  for (const p of prev.proposals) {
    if (!picked.has(p.sage.id)) continue;
    const sageId = p.sage.id.trim();
    if (sageId.length > 20 || sageId.includes('"')) { skipped++; continue; }
    if ((p.status === "match" || p.status === "conflict") && p.matchId) {
      if (kind === "employee") {
        const { error } = await admin.from("employees").update({ sage_employee_id: sageId }).eq("id", p.matchId);
        if (error) return { linked, created, skipped, error: error.message };
      } else {
        const cur = mustRead("the vendors", await admin.from("vendors").select("phone, email, website, billing_address1, billing_address2, billing_city, billing_state, billing_zip").eq("id", p.matchId).maybeSingle());
        const { error } = await admin.from("vendors").update({ sage_vendor_id: sageId, ...vendorPatch(details.get(sageId), (cur ?? {}) as Record<string, string | null>) }).eq("id", p.matchId);
        if (error) return { linked, created, skipped, error: error.message };
      }
      linked++;
    } else if (p.status === "new" && kind === "vendor" && vendorKindFor(sageId) !== "cannabis" && !p.sage.inactive) {
      const slug = `${p.sage.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${Date.now().toString(36)}${inserts.length}`;
      inserts.push({ display_name: p.sage.name, slug, status: "draft", vendor_kind: vendorKindFor(sageId), sage_vendor_id: sageId, ...vendorPatch(details.get(sageId)) });
    } else skipped++;
  }
  // SP1: new vendors go in batches (the 03-and-above quick add can be ~200 rows).
  for (let i = 0; i < inserts.length; i += 100) {
    const { error } = await admin.from("vendors").insert(inserts.slice(i, i + 100));
    if (error) return { linked, created, skipped, error: error.message };
    created += Math.min(100, inserts.length - i);
  }
  return { linked, created, skipped };
}

/** SP1: every active Sage vendor at 03- and above that is not linked yet (new ones and clean name matches). */
export async function group3PlusPicks(): Promise<string[]> {
  const prev = await previewSageList("vendor");
  if (!prev) return [];
  return prev.proposals.filter((p) => isGroup3Plus(p.sage.id) && !p.sage.inactive && (p.status === "new" || p.status === "match")).map((p) => p.sage.id);
}
