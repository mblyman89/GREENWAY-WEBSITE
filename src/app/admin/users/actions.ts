"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { requirePermission } from "@/lib/auth/session";
import { resolveSiteBase, validateNewPassword } from "@/lib/auth/set-password-core";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { recordAudit } from "@/lib/auth/audit";
import {
  guardRoleChange,
  guardActiveChange,
  guardGrantRole,
  guardAccountChange,
  checkEmailChange,
  emailDrift,
  nameAfterEmailChange,
  checkDisplayName,
  isKnownRole,
  BAN_PERMANENT,
  BAN_LIFT,
} from "@/lib/auth/user-guards-core";
import type { StaffRole } from "@/lib/supabase/types";
import { employeeForSignIn } from "@/lib/staffing/employee-login-link-store";

const BASE = "/admin/users";

function bounce(kind: "error" | "ok", message: string): never {
  revalidatePath(BASE);
  redirect(`${BASE}?${kind}=${encodeURIComponent(message)}`);
}

async function countActiveOwners(): Promise<number> {
  const admin = createSupabaseAdminClient();
  const { count } = await admin
    .from("staff_profiles")
    .select("id", { count: "exact", head: true })
    .eq("role", "owner")
    .eq("active", true);
  return count ?? 0;
}

/**
 * Task S-c: every guard here is enforced server-side via the pure core in
 * user-guards-core.ts (self-rule, rank rule, privilege ceiling, last-owner
 * rule) and every outcome — including refusals — is surfaced in the UI and
 * written to the audit log. Silent returns are gone.
 */
export async function updateUserRole(formData: FormData): Promise<void> {
  const session = await requirePermission("users.manage");

  const userId = String(formData.get("userId") ?? "");
  const role = String(formData.get("role") ?? "");
  if (!userId) bounce("error", "Missing user id.");
  if (!isKnownRole(role)) bounce("error", "Unknown role.");
  const newRole = role as StaffRole;

  const admin = createSupabaseAdminClient();
  const { data: target } = await admin
    .from("staff_profiles")
    .select("role, email, active")
    .eq("id", userId)
    .maybeSingle();
  if (!target) bounce("error", "That user no longer exists.");

  const guard = guardRoleChange({
    actorId: session.userId,
    actorRole: session.profile.role,
    targetId: userId,
    targetRole: target.role as StaffRole,
    targetActive: Boolean(target.active),
    newRole,
    activeOwnerCount: await countActiveOwners(),
  });
  if (!guard.ok) {
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      action: "user.role.update.blocked",
      entityType: "staff_profile",
      entityId: userId,
      before: { role: target.role },
      after: { attempted_role: newRole, reason: guard.reason },
    });
    bounce("error", guard.reason);
  }

  if (target.role === newRole) bounce("ok", "No change — they already have that role.");

  const { error } = await admin.from("staff_profiles").update({ role: newRole }).eq("id", userId);
  if (error) bounce("error", error.message);

  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    action: "user.role.update",
    entityType: "staff_profile",
    entityId: userId,
    before: { role: target.role },
    after: { role: newRole },
  });

  bounce("ok", `${target.email ?? "User"} is now ${newRole}.`);
}

export async function setUserActive(formData: FormData): Promise<void> {
  const session = await requirePermission("users.manage");

  const userId = String(formData.get("userId") ?? "");
  const nextActive = String(formData.get("active") ?? "") === "true";
  if (!userId) bounce("error", "Missing user id.");

  const admin = createSupabaseAdminClient();
  const { data: target } = await admin
    .from("staff_profiles")
    .select("role, email, active")
    .eq("id", userId)
    .maybeSingle();
  if (!target) bounce("error", "That user no longer exists.");

  const guard = guardActiveChange({
    actorId: session.userId,
    actorRole: session.profile.role,
    targetId: userId,
    targetRole: target.role as StaffRole,
    targetActive: Boolean(target.active),
    nextActive,
    activeOwnerCount: await countActiveOwners(),
  });
  if (!guard.ok) {
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      action: nextActive ? "user.activate.blocked" : "user.deactivate.blocked",
      entityType: "staff_profile",
      entityId: userId,
      after: { attempted_active: nextActive, reason: guard.reason },
    });
    bounce("error", guard.reason);
  }

  const { error } = await admin
    .from("staff_profiles")
    .update({ active: nextActive })
    .eq("id", userId);
  if (error) bounce("error", error.message);

  // Auth-layer enforcement, verified against @supabase/auth-js:
  //  - deactivate → permanent ban (blocks new sign-ins AND token refresh);
  //  - reactivate → lift the ban.
  // The admin panel itself locks them out on the very next request either way,
  // because getStaffSession() re-reads profile.active every time and RLS's
  // is_staff() requires active=true — the ban is defense-in-depth so even the
  // raw Supabase APIs go dark for them.
  let banApplied = true;
  const { error: banError } = await admin.auth.admin.updateUserById(userId, {
    ban_duration: nextActive ? BAN_LIFT : BAN_PERMANENT,
  });
  if (banError) banApplied = false;

  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    action: nextActive ? "user.activate" : "user.deactivate",
    entityType: "staff_profile",
    entityId: userId,
    before: { active: target.active },
    after: { active: nextActive, auth_ban: nextActive ? "lifted" : "applied", ban_ok: banApplied },
  });

  if (nextActive) {
    bounce(
      "ok",
      banApplied
        ? `${target.email ?? "User"} reactivated — they can sign in again.`
        : `${target.email ?? "User"} reactivated, but lifting the sign-in ban failed — check Supabase Auth.`,
    );
  }
  // Phase 5 (G-54): name the linked employee file so the other half is one click away.
  const linkedEmp = await employeeForSignIn(userId);
  const fileHint = linkedEmp
    ? linkedEmp.status === "terminated"
      ? ` Their employee file (${linkedEmp.fullName}) is already terminated.`
      : ` If you're letting them go, press Terminate on ${linkedEmp.fullName}'s employee file (Employees → ${linkedEmp.fullName}).`
    : " If you're letting them go, run the offboarding checklist on their employee file too.";
  bounce(
    "ok",
    banApplied
      ? `${target.email ?? "User"} deactivated — access is cut off and sign-in is banned.${fileHint}`
      : `${target.email ?? "User"} deactivated — the back office is locked for them, but the auth ban failed; check Supabase Auth.`,
  );
}

export async function inviteUser(formData: FormData): Promise<void> {
  const session = await requirePermission("users.manage");

  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const role = String(formData.get("role") ?? "readonly");
  if (!email || !email.includes("@")) bounce("error", "Enter a valid email address.");
  if (!isKnownRole(role)) bounce("error", "Unknown role.");
  const newRole = role as StaffRole;

  // Privilege ceiling applies to invites too: an admin cannot mint an owner.
  const grant = guardGrantRole(session.profile.role, newRole);
  if (!grant.ok) {
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      action: "user.invite.blocked",
      entityType: "staff_profile",
      entityId: email,
      after: { attempted_role: newRole, reason: grant.reason },
    });
    bounce("error", grant.reason);
  }

  // GW-017: point the invite email at the set-password page. Invite links use
  // Supabase's legacy token flow (PKCE unsupported for invites), so the tokens
  // arrive in the URL fragment — the set-password page is a client page that
  // reads the fragment, establishes the session, and lets the invitee choose
  // a password. Without redirectTo, the link lands on the dashboard Site URL
  // where the PKCE-only browser client can't finish the sign-in.
  const hdrs = await headers();
  const siteBase = resolveSiteBase({
    envSiteUrl: process.env.NEXT_PUBLIC_SITE_URL,
    forwardedProto: hdrs.get("x-forwarded-proto"),
    forwardedHost: hdrs.get("x-forwarded-host"),
    host: hdrs.get("host"),
  });

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.auth.admin.inviteUserByEmail(
    email,
    siteBase ? { redirectTo: `${siteBase}/admin/account/set-password` } : {},
  );
  if (error || !data?.user) {
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      action: "user.invite.failed",
      entityType: "staff_profile",
      entityId: email,
      after: { error: error?.message },
    });
    bounce("error", error?.message ?? "Invite failed — check the email and try again.");
  }

  const { error: upsertError } = await admin
    .from("staff_profiles")
    .upsert({ id: data.user.id, email, role: newRole, active: true }, { onConflict: "id" });
  if (upsertError) bounce("error", upsertError.message);

  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    action: "user.invite",
    entityType: "staff_profile",
    entityId: data.user.id,
    after: { email, role: newRole },
  });

  bounce("ok", `Invite sent to ${email} as ${newRole}. They'll get an email to set a password.`);
}

/* ------------------------------------------------------------------ */
/* Sign-in account management — password reset, temp password, email   */
/* ------------------------------------------------------------------ */
// Owner request (verbatim): "I need your help enhancing the back office so my
// employees/ users can have an easier time reseting their passwords. I am
// hoping there is an all in app solution, so I do not have to go to supabase to
// figure anything out anymore. I also need a way to edit the users email
// address in the back office."
//
// Everything here goes through the Supabase Auth admin API (service role), so
// nothing needs doing in the Supabase dashboard. The rank rule
// (guardAccountChange) is enforced server-side and every outcome is audited.

async function siteBaseFromHeaders(): Promise<string> {
  const hdrs = await headers();
  return resolveSiteBase({
    envSiteUrl: process.env.NEXT_PUBLIC_SITE_URL,
    forwardedProto: hdrs.get("x-forwarded-proto"),
    forwardedHost: hdrs.get("x-forwarded-host"),
    host: hdrs.get("host"),
  });
}

/** Load the target and apply the rank rule; bounces (and audits) on refusal. */
async function loadAccountTarget(action: string, formData: FormData) {
  const session = await requirePermission("users.manage");
  const userId = String(formData.get("userId") ?? "");
  if (!userId) bounce("error", "Missing user id.");
  const admin = createSupabaseAdminClient();
  const { data: target, error } = await admin
    .from("staff_profiles")
    .select("role, email, full_name")
    .eq("id", userId)
    .maybeSingle();
  if (error) bounce("error", `Could not read that user: ${error.message}`);
  if (!target) bounce("error", "That user no longer exists.");
  const guard = guardAccountChange({
    actorId: session.userId,
    actorRole: session.profile.role,
    targetId: userId,
    targetRole: target.role as StaffRole,
  });
  if (!guard.ok) {
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      action: `${action}.blocked`,
      entityType: "staff_profile",
      entityId: userId,
      after: { reason: guard.reason },
    });
    bounce("error", guard.reason);
  }
  // The sign-in email is the truth for where a reset email goes.
  const { data: authUser } = await admin.auth.admin.getUserById(userId);
  const signInEmail = authUser?.user?.email ?? target.email;
  return { session, admin, userId, target, signInEmail };
}

/** Email the user a "set a new password" link (lands on /admin/account/set-password). */
export async function sendPasswordReset(formData: FormData): Promise<void> {
  const { session, admin, userId, signInEmail } = await loadAccountTarget("user.password.reset", formData);
  const siteBase = await siteBaseFromHeaders();
  // The service-role client uses the implicit flow, so the email link returns
  // the session in the URL fragment — exactly what the invite set-password
  // page already handles, and it works on any device (no PKCE verifier).
  const { error } = await admin.auth.resetPasswordForEmail(
    signInEmail,
    siteBase ? { redirectTo: `${siteBase}/admin/account/set-password` } : {},
  );
  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    action: error ? "user.password.reset.failed" : "user.password.reset",
    entityType: "staff_profile",
    entityId: userId,
    after: { email: signInEmail, error: error?.message },
  });
  if (error) bounce("error", `Reset email failed: ${error.message}. You can set a temporary password instead.`);
  bounce("ok", `Password reset email sent to ${signInEmail}. The link opens a page where they choose a new password.`);
}

/** Set a temporary password directly — no email needed. */
export async function setTemporaryPassword(formData: FormData): Promise<void> {
  const password = String(formData.get("password") ?? "");
  const check = validateNewPassword(password, String(formData.get("confirm") ?? ""));
  if (!check.ok) bounce("error", check.reason);
  const { session, admin, userId, signInEmail } = await loadAccountTarget("user.password.set", formData);
  const { error } = await admin.auth.admin.updateUserById(userId, { password });
  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    action: error ? "user.password.set.failed" : "user.password.set",
    entityType: "staff_profile",
    entityId: userId,
    // Never record the password itself.
    after: { email: signInEmail, error: error?.message },
  });
  if (error) bounce("error", `Could not set the password: ${error.message}`);
  bounce(
    "ok",
    `Temporary password set for ${signInEmail}. Give it to them in person; they can change it from "Change my password" after signing in.`,
  );
}

/** Change the sign-in email (Supabase Auth) and the back-office copy together. */
export async function changeUserEmail(formData: FormData): Promise<void> {
  const { session, admin, userId, target, signInEmail } = await loadAccountTarget("user.email.update", formData);
  const check = checkEmailChange(
    String(formData.get("email") ?? ""),
    String(formData.get("confirm") ?? ""),
    signInEmail,
  );
  if (!check.ok) bounce("error", check.reason);
  // email_confirm: the admin vouches for the address, so the change applies
  // immediately (no confirmation emails to old/new address).
  const { error } = await admin.auth.admin.updateUserById(userId, { email: check.email, email_confirm: true });
  if (error) {
    await recordAudit({
      actorId: session.userId,
      actorEmail: session.email,
      action: "user.email.update.failed",
      entityType: "staff_profile",
      entityId: userId,
      before: { email: signInEmail },
      after: { attempted_email: check.email, error: error.message },
    });
    bounce("error", `Could not change the sign-in email: ${error.message}`);
  }
  const newName = nameAfterEmailChange(target.full_name, [target.email, signInEmail], check.email);
  const { error: profErr } = await admin
    .from("staff_profiles")
    .update(newName ? { email: check.email, full_name: newName } : { email: check.email })
    .eq("id", userId);
  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    action: "user.email.update",
    entityType: "staff_profile",
    entityId: userId,
    before: { email: target.email, sign_in_email: signInEmail },
    after: { email: check.email, profile_ok: !profErr, profile_error: profErr?.message },
  });
  if (profErr) {
    bounce("error", `Sign-in email changed to ${check.email}, but the back-office copy failed to save (${profErr.message}). Press "Use sign-in email" on their row to retry.`);
  }
  bounce("ok", `Email changed to ${check.email}. They sign in with the new address from now on.`);
}

/** Copy the sign-in email onto the back-office profile (fixes edits made in Supabase). */
export async function syncUserEmail(formData: FormData): Promise<void> {
  const { session, admin, userId, target, signInEmail } = await loadAccountTarget("user.email.sync", formData);
  const drift = emailDrift(target.email, signInEmail);
  if (!drift) bounce("ok", "Already matches the sign-in email.");
  const syncName = nameAfterEmailChange(target.full_name, [target.email], drift);
  const { error } = await admin
    .from("staff_profiles")
    .update(syncName ? { email: drift, full_name: syncName } : { email: drift })
    .eq("id", userId);
  if (error) bounce("error", `Could not update the email: ${error.message}`);
  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    action: "user.email.sync",
    entityType: "staff_profile",
    entityId: userId,
    before: { email: target.email },
    after: { email: drift },
  });
  bounce("ok", `Back-office email updated to ${drift}.`);
}

/** Edit the name shown in large type on the Users page (blank = show the email). */
export async function updateUserName(formData: FormData): Promise<void> {
  const check = checkDisplayName(String(formData.get("fullName") ?? ""));
  if (!check.ok) bounce("error", check.reason);
  const { session, admin, userId, target } = await loadAccountTarget("user.name.update", formData);
  const { error } = await admin.from("staff_profiles").update({ full_name: check.name }).eq("id", userId);
  if (error) bounce("error", `Could not save the name: ${error.message}`);
  await recordAudit({
    actorId: session.userId,
    actorEmail: session.email,
    action: "user.name.update",
    entityType: "staff_profile",
    entityId: userId,
    before: { full_name: target.full_name },
    after: { full_name: check.name },
  });
  bounce("ok", check.name ? `Name saved: ${check.name}.` : `Name cleared; showing ${target.email}.`);
}
