"use server";
/**
 * COMP C2 - competition setup actions. Create / edit, finalize (freeze the
 * standings), cancel, archive. Setup needs promotions.manage (owner, admin,
 * manager); viewing needs reports.view. Every write is audited.
 */
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth/session";
import { recordAudit } from "@/lib/auth/audit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { normalizeRules, validateCompetition, computeStandings } from "@/lib/reports/competitions-core";
import { getCompetition, loadCompetitionLines, loadScoringInputs } from "@/lib/reports/competitions-store";

const BASE = "/admin/reports/competitions";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function all(fd: FormData, k: string): string[] {
  return fd.getAll(k).map((v) => String(v).trim()).filter(Boolean);
}
function csv(fd: FormData, k: string): string[] {
  return String(fd.get(k) ?? "").split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
}
function num(fd: FormData, k: string): number | null {
  const raw = String(fd.get(k) ?? "").trim();
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export async function saveCompetitionAction(fd: FormData): Promise<void> {
  const session = await requirePermission("promotions.manage");
  const id = String(fd.get("id") ?? "").trim();
  const name = String(fd.get("name") ?? "").trim();
  // C3: "composite" is a scoring option over net sales + units, not a stored metric (rules.scoring, no migration).
  const metricRaw = String(fd.get("metric") ?? "net_sales");
  const isComposite = metricRaw === "composite";
  const metric = isComposite ? "net_sales" : metricRaw;
  const fairness = String(fd.get("fairness") ?? "none");
  const salesWeight = num(fd, "sales_weight") ?? 50;
  // Dollars only when the score itself is dollars (plain net sales, no per-hour / per-customer / composite).
  const scoreIsDollars = metric === "net_sales" && !isComposite && (fairness === "none" || fairness === "weekday");
  const format = String(fd.get("format") ?? "leaderboard");
  const startsOn = String(fd.get("starts_on") ?? "");
  const endsOn = String(fd.get("ends_on") ?? "");
  // Goal / minimum are typed in DOLLARS for net sales; stored in cents.
  const toStore = (v: number | null) => (v == null ? null : scoreIsDollars ? Math.round(v * 100) : v);
  const goalValue = toStore(num(fd, "goal_value"));
  const minQualifying = toStore(num(fd, "min_qualifying"));
  const errs = validateCompetition({ name, startsOn, endsOn, metric, format, goalValue });
  if (errs.length) redirect(`${BASE}${id ? `/${id}` : ""}?edit=1&error=${encodeURIComponent(errs.join(" "))}`);

  const rules = normalizeRules({
    vendorIds: all(fd, "vendorIds").filter((x) => UUID.test(x)),
    brandIds: all(fd, "brandIds").filter((x) => UUID.test(x)),
    categories: all(fd, "categories"),
    inventoryTypes: all(fd, "inventoryTypes"),
    sizesGrams: all(fd, "sizesGrams").map(Number),
    productKeys: csv(fd, "productKeys"),
    nameContains: csv(fd, "nameContains"),
    fullPriceOnly: fd.get("fullPriceOnly") === "on",
    scoring: {
      composite: isComposite ? { salesWeight, unitsWeight: 100 - Math.max(0, Math.min(100, salesWeight)) } : null,
      fairness,
      minHours: num(fd, "min_hours"),
    },
  });
  const sponsor = String(fd.get("sponsor_vendor_id") ?? "").trim();
  const eligible = all(fd, "eligible").filter((x) => UUID.test(x));
  const prizes = [1, 2, 3]
    .map((place) => ({ place, label: String(fd.get(`prize_${place}`) ?? "").trim().slice(0, 200) }))
    .filter((p) => p.label);

  const row = {
    name: name.slice(0, 120),
    description: String(fd.get("description") ?? "").trim().slice(0, 2000),
    format,
    metric,
    starts_on: startsOn,
    ends_on: endsOn,
    sponsor_vendor_id: UUID.test(sponsor) ? sponsor : null,
    sponsor_label: String(fd.get("sponsor_label") ?? "").trim().slice(0, 120),
    rules,
    eligible_employee_ids: eligible.length ? eligible : null,
    goal_value: format === "goal" ? goalValue : null,
    min_qualifying: minQualifying && minQualifying > 0 ? minQualifying : null,
    prizes,
    updated_by: session.profile.id,
  };
  const admin = createSupabaseAdminClient();
  let savedId = id;
  if (id) {
    const cur = await getCompetition(id);
    if (!cur) redirect(`${BASE}?error=${encodeURIComponent("That competition no longer exists.")}`);
    if (cur.status === "finalized") redirect(`${BASE}/${id}?error=${encodeURIComponent("A finalized competition cannot be edited; its results are frozen.")}`);
    const { error } = await admin.from("sales_competitions").update(row).eq("id", id);
    if (error) redirect(`${BASE}/${id}?edit=1&error=${encodeURIComponent(`Could not save (${error.code ?? "?"}): ${error.message}`)}`);
    await recordAudit({ actorId: session.profile.id, action: "competition.update", entityType: "sales_competition", entityId: id, before: cur, after: row });
  } else {
    const { data, error } = await admin
      .from("sales_competitions")
      .insert({ ...row, status: "active", created_by: session.profile.id })
      .select("id")
      .single();
    if (error || !data) redirect(`${BASE}?edit=1&error=${encodeURIComponent(`Could not save (${error?.code ?? "?"}): ${error?.message ?? "no row"}`)}`);
    savedId = (data as { id: string }).id;
    await recordAudit({ actorId: session.profile.id, action: "competition.create", entityType: "sales_competition", entityId: savedId, after: row });
  }
  revalidatePath(BASE);
  redirect(`${BASE}/${savedId}?saved=1`);
}

export async function finalizeCompetitionAction(fd: FormData): Promise<void> {
  const session = await requirePermission("promotions.manage");
  const id = String(fd.get("id") ?? "");
  const c = await getCompetition(id);
  if (!c) redirect(`${BASE}?error=${encodeURIComponent("That competition no longer exists.")}`);
  if (c.status === "finalized") redirect(`${BASE}/${id}`);
  const lines = await loadCompetitionLines(c.starts_on, c.ends_on);
  const inputs = await loadScoringInputs(c, c.ends_on);
  const standings = computeStandings(lines, {
    rules: c.rules,
    metric: c.metric,
    eligible: c.eligible_employee_ids,
    minQualifying: c.min_qualifying,
    goalValue: c.goal_value,
    scoring: c.rules.scoring,
    dayFactors: inputs.dayFactors,
    hoursByEmployee: inputs.hoursByEmployee,
  });
  const frozenAt = new Date().toISOString();
  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("sales_competitions")
    .update({ status: "finalized", final_results: { standings, frozenAt, scoring: c.rules.scoring ?? null, dayFactors: inputs.dayFactors }, finalized_at: frozenAt, finalized_by: session.profile.id, updated_by: session.profile.id })
    .eq("id", id)
    .neq("status", "finalized");
  if (error) redirect(`${BASE}/${id}?error=${encodeURIComponent(`Could not finalize (${error.code ?? "?"}): ${error.message}`)}`);
  await recordAudit({ actorId: session.profile.id, action: "competition.finalize", entityType: "sales_competition", entityId: id, after: { top: standings.slice(0, 5), frozenAt } });
  revalidatePath(BASE);
  redirect(`${BASE}/${id}?finalized=1`);
}

export async function setCompetitionStateAction(fd: FormData): Promise<void> {
  const session = await requirePermission("promotions.manage");
  const id = String(fd.get("id") ?? "");
  const op = String(fd.get("op") ?? "");
  const patch =
    op === "cancel" ? { status: "cancelled" } :
    op === "reopen" ? { status: "active" } :
    op === "archive" ? { archived_at: new Date().toISOString() } :
    op === "unarchive" ? { archived_at: null } : null;
  if (!patch || !UUID.test(id)) redirect(BASE);
  const admin = createSupabaseAdminClient();
  let q = admin.from("sales_competitions").update({ ...patch, updated_by: session.profile.id }).eq("id", id);
  if (op === "cancel" || op === "reopen") q = q.neq("status", "finalized");
  const { error } = await q;
  if (error) redirect(`${BASE}/${id}?error=${encodeURIComponent(`Could not update (${error.code ?? "?"}): ${error.message}`)}`);
  await recordAudit({ actorId: session.profile.id, action: `competition.${op}`, entityType: "sales_competition", entityId: id, after: patch });
  revalidatePath(BASE);
  redirect(op === "archive" ? BASE : `${BASE}/${id}`);
}
