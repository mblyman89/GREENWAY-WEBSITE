"use server";

/**
 * Self-service "Forgot your password?" for the staff login page.
 *
 * Owner request (verbatim): "I need your help enhancing the back office so my
 * employees/ users can have an easier time reseting their passwords. I am
 * hoping there is an all in app solution, so I do not have to go to supabase
 * to figure anything out anymore."
 *
 * - Only ACTIVE staff profiles get an email; the reply is identical either way
 *   so the form cannot be used to learn which emails have accounts (GW-018).
 * - Sent with the service-role client, whose auth flow is implicit, so the
 *   link returns the session in the URL fragment to
 *   /admin/account/set-password (the same page invites use) and works on any
 *   device. Supabase Auth applies its own per-email rate limit.
 */
import { headers } from "next/headers";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { resolveSiteBase } from "@/lib/auth/set-password-core";
import { normalizeEmail } from "@/lib/auth/user-guards-core";
import { recordAudit } from "@/lib/auth/audit";

export type ForgotResult = { ok: true } | { ok: false; message: string };

export async function requestPasswordReset(rawEmail: string): Promise<ForgotResult> {
  const email = normalizeEmail(rawEmail);
  if (!email.includes("@")) return { ok: false, message: "Enter your email address first." };
  if (!isSupabaseServiceConfigured) return { ok: false, message: "Sign-in service is not configured." };

  const admin = createSupabaseAdminClient();
  const { data: profile, error } = await admin
    .from("staff_profiles")
    .select("id, email, active")
    .ilike("email", email)
    .eq("active", true)
    .limit(1)
    .maybeSingle();
  if (error) return { ok: false, message: "We couldn't reach the sign-in service. Try again in a moment." };
  if (!profile) return { ok: true }; // neutral: unknown or inactive

  // Reset goes to the address they actually sign in with.
  const { data: authUser } = await admin.auth.admin.getUserById(profile.id);
  const signInEmail = authUser?.user?.email ?? profile.email;

  const hdrs = await headers();
  const siteBase = resolveSiteBase({
    envSiteUrl: process.env.NEXT_PUBLIC_SITE_URL,
    forwardedProto: hdrs.get("x-forwarded-proto"),
    forwardedHost: hdrs.get("x-forwarded-host"),
    host: hdrs.get("host"),
  });
  const { error: sendErr } = await admin.auth.resetPasswordForEmail(
    signInEmail,
    siteBase ? { redirectTo: `${siteBase}/admin/account/set-password` } : {},
  );
  await recordAudit({
    actorId: profile.id,
    actorEmail: signInEmail,
    action: sendErr ? "user.password.reset.failed" : "user.password.reset",
    entityType: "staff_profile",
    entityId: profile.id,
    after: { email: signInEmail, via: "self-service", error: sendErr?.message },
  });
  if (sendErr && /rate|too many|seconds/i.test(sendErr.message)) {
    return { ok: false, message: "A reset email was sent very recently. Wait a minute, then try again." };
  }
  return { ok: true };
}
