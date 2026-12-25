/**
 * One owner alert per dedupe key: the row in compliance_reminder_log is the claim,
 * then email and/or push. Kept apart from the CCRS uploader so register code can
 * alert the owner without pulling mail-reading code into a browser bundle.
 */
import "server-only";

import type { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isPushConfigured, sendPushToAll } from "./push";
import { sendStaffAlertEmail } from "@/lib/orders/staff-alert-email";
import { WATCH_CLAIM_PENDING } from "@/lib/pos/cutover-watch-core";

type Admin = ReturnType<typeof createSupabaseAdminClient>;
export const AUTO_UPLOAD_ALERT_STAGE = "ccrs_auto_upload";
const clip = (s: string, n = 2000) => (s.length > n ? `${s.slice(0, n - 1)}\u2026` : s);

const staffEmails = () => (process.env.ORDER_STAFF_EMAILS ?? "").split(",").map((s) => s.trim()).filter(Boolean);

export async function alertOwnerOnce(admin: Admin, dedupeKey: string, subject: string, body: string, anchorUrl: string, linkLabel = "Open the CCRS hub"): Promise<"sent" | "taken" | "no-channel" | "error"> {
  const emailOn = Boolean(process.env.RESEND_API_KEY && process.env.ORDER_EMAIL_FROM && staffEmails().length > 0);
  const pushOn = isPushConfigured();
  if (!emailOn && !pushOn) return "no-channel";
  try {
    const { error } = await admin.from("compliance_reminder_log").insert({ dedupe_key: dedupeKey, stage: AUTO_UPLOAD_ALERT_STAGE, week_key: null, channel: "email", subject: clip(subject, 300), recipients: WATCH_CLAIM_PENDING });
    if (error) return error.code === "23505" ? "taken" : "error";
  } catch {
    return "error";
  }
  const channels: string[] = [];
  const recipients: string[] = [];
  if (emailOn) {
    const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const r = await sendStaffAlertEmail({
      apiKey: process.env.RESEND_API_KEY ?? "",
      from: process.env.ORDER_EMAIL_FROM ?? "",
      to: staffEmails(),
      subject,
      html: `<p>${esc(body)}</p><p><a href="${esc(anchorUrl)}">${esc(linkLabel)}</a></p>`,
    }).catch(() => ({ ok: false }));
    if (r.ok) {
      channels.push("email");
      recipients.push(...staffEmails());
    }
  }
  if (pushOn) {
    const n = await sendPushToAll({ title: subject, body: clip(body, 180), url: anchorUrl, tag: dedupeKey }).catch(() => 0);
    if (n > 0) {
      channels.push("push");
      recipients.push(`push:${n}`);
    }
  }
  try {
    await admin
      .from("compliance_reminder_log")
      .update({ channel: channels.length === 2 ? "email+push" : channels[0] ?? "email", recipients: recipients.length ? recipients.join(", ") : "UNDELIVERED" })
      .eq("dedupe_key", dedupeKey);
  } catch {
    /* the claim already prevents a repeat */
  }
  return "sent";
}
