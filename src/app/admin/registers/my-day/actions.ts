"use server";

/**
 * /admin/registers/my-day: server actions for the shop duties (D-LIST-2 S5).
 *
 *   completeDutyAction      check a duty off for its period (any staff login;
 *                           manager / owner duties need that role)
 *   undoDutyAction          soft undo (the person who checked it, or a manager+)
 *   reportSupplyAction      "we need ..." for the owner (any staff login;
 *                           an open request for the same item is merged)
 *   supplyStatusAction      ordered / received / dismissed (manager+)
 *   saveDutyAction          owner edits or adds a duty (requireBooksAccess)
 *   saveNagSettingsAction   owner switches the texts on / off (requireBooksAccess)
 *   sendNagTestAction       owner sends the reminder now (requireBooksAccess)
 * Every write records an audit_logs row. Nothing is ever deleted.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth/session";
import { requireBooksAccess } from "@/lib/accounting/books-access";
import { recordAudit } from "@/lib/auth/audit";
import { pacificToday } from "@/lib/reports/timezone";
import {
  canCompleteDuty,
  canResolveSupply,
  canUndoCompletion,
  checkDutyDraft,
  checkNote,
  checkSupplyDraft,
  periodKeyFor,
  validateNagForm,
  SUPPLY_STATUSES,
  type SupplyStatus,
} from "@/lib/registers/shop-duties-core";
import {
  getCompletion,
  getDuty,
  insertCompletion,
  insertDuty,
  reportSupply,
  runShopDutyNag,
  saveNagSettings,
  setSupplyStatus,
  undoCompletion,
  updateDuty,
  SHOP_DUTIES_MIGRATION_PENDING,
} from "@/lib/registers/shop-duties-store";

const PAGE = "/admin/registers/my-day";
type Tab = "duties" | "supplies" | "manage";

function back(tab: Tab, key: "error" | "ok", msg: string, cat?: string): never {
  revalidatePath(PAGE);
  const c = cat && /^[a-z]+$/.test(cat) ? `&cat=${cat}` : "";
  redirect(`${PAGE}?tab=${tab}${c}&${key}=${encodeURIComponent(msg)}`);
}

function str(f: FormData, k: string): string {
  return String(f.get(k) ?? "").trim();
}

function nameOf(s: { email: string; profile: { full_name?: string | null } }): string {
  return (s.profile.full_name ?? "").trim() || s.email;
}

export async function completeDutyAction(formData: FormData): Promise<void> {
  const session = await requirePermission("orders.manage");
  const cat = str(formData, "cat");
  const note = checkNote(formData.get("note"));
  if (!note.ok) return back("duties", "error", note.message, cat);
  const found = await getDuty(str(formData, "duty_id"));
  if (!found.ok) return back("duties", "error", found.missingSchema ? SHOP_DUTIES_MIGRATION_PENDING : found.error, cat);
  const duty = found.data;
  if (!duty || !duty.active) return back("duties", "error", "That duty was retired or not found. Nothing was saved.", cat);
  if (!canCompleteDuty(session.profile.role, duty.assignee)) {
    return back("duties", "error", `"${duty.title}" is a ${duty.assignee} duty. Ask a ${duty.assignee} to check it off. Nothing was saved.`, cat);
  }
  const periodKey = periodKeyFor(duty.cadence, pacificToday());
  const saved = await insertCompletion({ duty, periodKey, by: session.profile.id, byName: nameOf(session), note: note.value });
  if (!saved.ok) return back("duties", "error", saved.message, cat);
  await recordAudit({
    actorId: session.profile.id,
    actorEmail: session.email,
    action: "shop_duty.completed",
    entityType: "shop_duty_completions",
    entityId: saved.data.id,
    after: { duty: duty.title, dutyId: duty.id, periodKey, note: note.value },
  });
  back("duties", "ok", `Checked off: ${duty.title}.`, cat);
}

export async function undoDutyAction(formData: FormData): Promise<void> {
  const session = await requirePermission("orders.manage");
  const cat = str(formData, "cat");
  const found = await getCompletion(str(formData, "completion_id"));
  if (!found.ok) return back("duties", "error", found.missingSchema ? SHOP_DUTIES_MIGRATION_PENDING : found.error, cat);
  const c = found.data;
  if (!c) return back("duties", "error", "That check-off was already undone. Nothing was changed.", cat);
  if (!canUndoCompletion(session.profile.role, session.profile.id, c.completedBy)) {
    return back("duties", "error", "Only the person who checked it off, or a manager, can undo it. Nothing was changed.", cat);
  }
  const done = await undoCompletion(c.id, session.profile.id, nameOf(session));
  if (!done.ok) return back("duties", "error", done.message, cat);
  await recordAudit({
    actorId: session.profile.id,
    actorEmail: session.email,
    action: "shop_duty.undone",
    entityType: "shop_duty_completions",
    entityId: c.id,
    before: { duty: c.dutyTitle, periodKey: c.periodKey, completedBy: c.completedByName, completedAt: c.completedAt },
  });
  back("duties", "ok", `Undone: ${c.dutyTitle} is open again.`, cat);
}

export async function reportSupplyAction(formData: FormData): Promise<void> {
  const session = await requirePermission("orders.manage");
  const pick = str(formData, "common");
  const v = checkSupplyDraft({
    item: pick || formData.get("item"),
    quantity: formData.get("quantity"),
    urgency: formData.get("urgency"),
    note: formData.get("note"),
  });
  if (!v.ok) return back("supplies", "error", v.message);
  const saved = await reportSupply(v.value, session.profile.id, nameOf(session));
  if (!saved.ok) return back("supplies", "error", saved.message);
  await recordAudit({
    actorId: session.profile.id,
    actorEmail: session.email,
    action: saved.data.merged ? "shop_supply.reported_again" : "shop_supply.reported",
    entityType: "shop_supply_requests",
    entityId: saved.data.id,
    after: { ...v.value },
  });
  back("supplies", "ok", saved.data.merged ? `${v.value.item} was already on the list; marked as reported again.` : `${v.value.item} added to the supply list for the owner.`);
}

export async function supplyStatusAction(formData: FormData): Promise<void> {
  const session = await requirePermission("orders.manage");
  if (!canResolveSupply(session.profile.role)) return back("supplies", "error", "Only a manager or the owner updates supply requests. Nothing was changed.");
  const status = str(formData, "status");
  if (!(SUPPLY_STATUSES as readonly string[]).includes(status) || status === "open") return back("supplies", "error", "Unknown status. Nothing was changed.");
  const note = checkNote(formData.get("note"), 300);
  if (!note.ok) return back("supplies", "error", note.message);
  const id = str(formData, "request_id");
  const done = await setSupplyStatus(id, status as SupplyStatus, session.profile.id, nameOf(session), note.value);
  if (!done.ok) return back("supplies", "error", done.message);
  await recordAudit({
    actorId: session.profile.id,
    actorEmail: session.email,
    action: `shop_supply.${status}`,
    entityType: "shop_supply_requests",
    entityId: id,
    after: { status, note: note.value },
  });
  back("supplies", "ok", `Supply request marked ${status}.`);
}

export async function saveDutyAction(formData: FormData): Promise<void> {
  const session = await requireBooksAccess();
  const id = str(formData, "duty_id");
  const v = checkDutyDraft({
    title: formData.get("title"),
    detail: formData.get("detail"),
    category: formData.get("category"),
    cadence: formData.get("cadence"),
    weekday: formData.get("weekday"),
    monthDay: formData.get("monthDay"),
    assignee: formData.get("assignee"),
    href: formData.get("href"),
    nag: formData.get("nag"),
    sortOrder: formData.get("sortOrder"),
    active: id ? formData.get("active") ?? "off" : "on",
  });
  if (!v.ok) return back("manage", "error", v.message);
  const before = id ? await getDuty(id) : null;
  const saved = id ? await updateDuty(id, v.value, session.profile.id) : await insertDuty(v.value, session.profile.id);
  if (!saved.ok) return back("manage", "error", saved.message);
  const entityId = id || (saved.data as { id: string }).id;
  await recordAudit({
    actorId: session.profile.id,
    actorEmail: session.email,
    action: id ? "shop_duty.edited" : "shop_duty.added",
    entityType: "shop_duties",
    entityId,
    before: before && before.ok && before.data ? { ...before.data } : undefined,
    after: { ...v.value },
  });
  back("manage", "ok", id ? `Saved: ${v.value.title}.` : `Added: ${v.value.title}.`);
}

export async function saveNagSettingsAction(formData: FormData): Promise<void> {
  const session = await requireBooksAccess();
  const v = validateNagForm({
    enabled: formData.get("enabled") === "on",
    everyMinutes: formData.get("everyMinutes"),
    startHour: formData.get("startHour"),
    endHour: formData.get("endHour"),
    includeManager: formData.get("includeManager") === "on",
  });
  if (!v.ok) return back("manage", "error", v.message);
  const saved = await saveNagSettings(v.value, session.profile.id);
  if (!saved.ok) return back("manage", "error", saved.message);
  await recordAudit({
    actorId: session.profile.id,
    actorEmail: session.email,
    action: "shop_duty.nag_settings_saved",
    entityType: "site_settings",
    entityId: "shop_duty_nag",
    after: { ...v.value },
  });
  back("manage", "ok", v.value.enabled ? `Texts on: every ${v.value.everyMinutes} minutes while duties are open.` : "Text reminders are off.");
}

export async function sendNagTestAction(): Promise<void> {
  const session = await requireBooksAccess();
  const out = await runShopDutyNag({ force: true });
  await recordAudit({
    actorId: session.profile.id,
    actorEmail: session.email,
    action: "shop_duty.nag_test",
    entityType: "shop_duties",
    entityId: pacificToday(),
    after: { ...out },
  });
  if (out.sent === 0) return back("manage", "error", `No text sent: ${out.why}`);
  back("manage", "ok", `Sent ${out.sent} text${out.sent === 1 ? "" : "s"}${out.failed ? ` (${out.failed} failed)` : ""}. ${out.why}`);
}
