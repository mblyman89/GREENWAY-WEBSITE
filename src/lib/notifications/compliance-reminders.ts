/**
 * src/lib/notifications/compliance-reminders.ts  (Task W)
 *
 * SERVER orchestrator for CCRS deadline reminders — the "no way we could ever
 * miss the upload deadline" engine. Called by the daily cron route.
 *
 * What it does, in order:
 *   1. Plans today's WEEKLY reminders with the pure planner
 *      (planWeeklyReminders: Thursday heads-up, Saturday wrap, Sunday DUE,
 *      overdue-daily) against the ccrs_week_submissions ledger.
 *   2. Plans today's MONTHLY LIQ-1295 reminders with the pure planner
 *      (planMonthlyReminders: due-soon, due-today, overdue-daily) against the
 *      calendar's sign-offs via getCcrsFilingOverview.
 *   3. For each planned reminder, checks compliance_reminder_log by dedupe_key —
 *      a key can only ever be sent ONCE, so a re-run cron can never double-send.
 *   4. Sends email (Resend REST pattern from orders/notify.ts — env-gated) and
 *      Web Push (push.ts — env-gated) — whichever is configured.
 *   5. Inserts the log row recording stage/channel/recipients.
 *
 * Every send is best-effort and every failure is contained: a broken email
 * provider can't block push, and vice versa. If NEITHER channel is configured
 * the reminder is NOT logged, so it fires as soon as a channel comes online.
 *
 * Env (email):  RESEND_API_KEY, ORDER_EMAIL_FROM, ORDER_STAFF_EMAILS
 * Env (push):   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT
 */
import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { pacificToday, pacificDayKey, pacificHour } from "@/lib/reports/timezone";
import { planPosExceptionReminder } from "@/lib/pos/exception-reminder-core";
import { planWageOrderReminders } from "@/lib/payroll/wage-order-watch-core";
import { loadWageOrderWatchSnapshot } from "@/lib/payroll/wage-order-watch-store";
import { posExceptionSnapshot } from "@/lib/pos/sync-store";
import { planWeeklyReminders } from "@/lib/compliance/ccrs-week-core";
import { getWeekResolutions } from "@/lib/compliance/ccrs-week-store";
import { planMonthlyReminders } from "@/lib/compliance/ccrs-deadline-core";
import { getCcrsFilingOverview } from "@/lib/compliance/ccrs-filing-status";
import { getObligationContext } from "@/lib/compliance/obligation-waiver-store";
import { CCRS_LOGIN_LABEL } from "@/lib/compliance/ccrs-signin-core";
import { sendPushToAll, isPushConfigured } from "@/lib/notifications/push";
import { planLargeDraftNotice } from "@/lib/accounting/large-draft-notice-core";
import { loadUnapprovedDrafts } from "@/lib/accounting/large-draft-notice-store";
import { publicSiteOrigin } from "@/lib/site/site-domain-core";
import { evaluateAchCalendar, planAchCalendarReminders } from "@/lib/payments/ach-calendar-core";
import { getAchDoneMap } from "@/lib/payments/ach-guide-store";
import { opsPageView } from "@/lib/payments/ach-ops-store";
import { isLlamaParseConfigured } from "@/lib/inbound-email/llamaparse-provider";
import { planDeadlineReminders } from "@/lib/payments/timberland-deadline-core";
import { readOpenFilesForDeadlines } from "@/lib/payments/ach-file-ledger-store";
import { planDorExciseReminders, planReturnReminders } from "@/lib/compliance/compliance-calendar-core";
import { getDoneMap } from "@/lib/compliance/compliance-calendar-store";

const RESEND_ENDPOINT = "https://api.resend.com/emails";
const COMMAND_CENTER_PATH = "/admin/compliance/ccrs";

/** One reminder normalized across the weekly, monthly, POS and wage-order planners. */
type Reminder = {
  dedupeKey: string;
  stage: string;
  weekKey: string | null;
  subject: string;
  body: string;
  urgency: "info" | "warning" | "critical";
  /** AN-6: optional deep-link override (defaults to the CCRS Command Center). */
  linkPath?: string;
  /** AN-6: optional button label override. */
  linkLabel?: string;
  /** AN-6: optional footer override (defaults to the CCRS upload-portal note). */
  footnote?: string;
};

export type ReminderRunResult = {
  /** True when the run executed (DB configured). */
  ran: boolean;
  /** Reminders the planners produced for today. */
  planned: number;
  /** Reminders actually sent this run (not previously logged). */
  sent: number;
  /** Reminders skipped because their dedupe key was already logged. */
  deduped: number;
  /** Reminders skipped because no channel (email/push) is configured. */
  unsent: number;
  /** Human notes for the cron response / logs. */
  notes: string[];
};

function staffEmails(): string[] {
  return (process.env.ORDER_STAFF_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function isEmailConfigured(): boolean {
  return Boolean(
    process.env.RESEND_API_KEY && process.env.ORDER_EMAIL_FROM && staffEmails().length > 0,
  );
}

function urgencyColor(u: Reminder["urgency"]): string {
  if (u === "critical") return "#b91c1c";
  if (u === "warning") return "#b45309";
  return "#12351f";
}

function reminderHtml(r: Reminder, linkUrl: string): string {
  const footnote =
    r.footnote ??
    `Upload portal: <a href="https://cannabisreporting.lcb.wa.gov">cannabisreporting.lcb.wa.gov</a> (${CCRS_LOGIN_LABEL} login).
        This is an automated Greenway compliance reminder; it repeats until the week is recorded as
        submitted or nothing-to-report.`;
  return `
    <div style="font-family:system-ui,Arial,sans-serif;color:#111;max-width:560px">
      <h2 style="color:${urgencyColor(r.urgency)};margin-bottom:4px">${r.subject}</h2>
      <p style="line-height:1.5">${r.body}</p>
      <p>
        <a href="${linkUrl}"
           style="display:inline-block;background:#12351f;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">
          ${r.linkLabel ?? "Open the Compliance Command Center"}
        </a>
      </p>
      <p style="color:#555;font-size:13px">
        ${footnote}
      </p>
    </div>`;
}

async function sendReminderEmail(r: Reminder): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY ?? "";
  const from = process.env.ORDER_EMAIL_FROM ?? "";
  const to = staffEmails();
  if (!apiKey || !from || to.length === 0) return false;
  const site = publicSiteOrigin(process.env); // R40: one canonical host (www)
  try {
    const res = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to,
        subject: r.subject,
        html: reminderHtml(r, `${site}${r.linkPath ?? COMMAND_CENTER_PATH}`),
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function alreadySent(dedupeKeys: string[]): Promise<Set<string>> {
  const sent = new Set<string>();
  if (dedupeKeys.length === 0) return sent;
  try {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin
      .from("compliance_reminder_log")
      .select("dedupe_key")
      .in("dedupe_key", dedupeKeys);
    if (error) console.error("[compliance-reminders] send log unreadable; a reminder may repeat:", error.message);
    for (const row of (data as { dedupe_key: string }[] | null) ?? []) {
      sent.add(row.dedupe_key);
    }
  } catch {
    // Fail SAFE for the deadline (better a rare duplicate than a missed
    // reminder) — but the unique constraint on dedupe_key still prevents a
    // second log row, and the next run will see it.
  }
  return sent;
}

async function logReminder(r: Reminder, channel: string, recipients: string): Promise<void> {
  try {
    const admin = createSupabaseAdminClient();
    await admin.from("compliance_reminder_log").insert({
      dedupe_key: r.dedupeKey,
      stage: r.stage,
      week_key: r.weekKey,
      channel,
      subject: r.subject,
      recipients,
    });
  } catch {
    // best effort — unique constraint makes a duplicate insert a no-op error
  }
}

/**
 * Plan + send today's compliance reminders: weekly CCRS, monthly LIQ-1295,
 * unresolved POS exceptions, and (books-40c) wage-order answer and lien
 * deadlines. Idempotent per day: safe to invoke multiple times.
 */
export async function runComplianceReminders(): Promise<ReminderRunResult> {
  const result: ReminderRunResult = {
    ran: false,
    planned: 0,
    sent: 0,
    deduped: 0,
    unsent: 0,
    notes: [],
  };
  if (!isSupabaseServiceConfigured) {
    result.notes.push("Supabase service not configured; skipped.");
    return result;
  }
  result.ran = true;

  const todayIso = pacificToday();

  // S-12d: the first day of sales + written dismissals, read ONCE for both
  // planners. Fails safe: unreadable -> EMPTY_CONTEXT -> reminders as before.
  const obligationCtx = await getObligationContext();

  // 1) Weekly CCRS reminders from the submission ledger.
  const reminders: Reminder[] = [];
  try {
    const resolutions = await getWeekResolutions(8);
    for (const r of planWeeklyReminders(todayIso, resolutions, { lookbackWeeks: 4, ctx: obligationCtx, hour: pacificHour(new Date()) })) {
      reminders.push({
        dedupeKey: r.dedupeKey,
        stage: r.stage,
        weekKey: r.weekKey,
        subject: r.subject,
        body: r.body,
        urgency: r.urgency,
      });
    }
  } catch (e) {
    result.notes.push(
      `Weekly planner failed: ${e instanceof Error ? e.message : "unknown error"}`,
    );
  }

  // 2) Monthly LIQ-1295 reminders, quiet only once the month is signed off.
  try {
    const filing = await getCcrsFilingOverview(todayIso, { lookbackMonths: 3, ctx: obligationCtx });
    if (filing.available) {
      for (const m of planMonthlyReminders(todayIso, filing.periods)) {
        reminders.push({
          dedupeKey: m.dedupeKey,
          stage: m.stage,
          weekKey: null,
          subject: m.subject,
          body: m.body,
          urgency: m.urgency,
          linkPath: "/admin/compliance/calendar",
          linkLabel: "Open the compliance calendar",
          footnote: "Pay the excise and send the LIQ-1295 to the LCB. Then mark the month done on the compliance calendar; until then this reminder repeats.",
        });
      }
    }
  } catch (e) {
    result.notes.push(
      `Monthly planner failed: ${e instanceof Error ? e.message : "unknown error"}`,
    );
  }

  // 3) AN-6: daily nag while ANY register exception sits unresolved. The
  //    dedupe key is per Pacific day, so this re-fires each day the queue is
  //    non-empty and goes quiet the day it drains. Best-effort — a failed
  //    snapshot must never break the CCRS deadline reminders above.
  try {
    const snap = await posExceptionSnapshot();
    const r = planPosExceptionReminder(todayIso, {
      count: snap.count,
      oldestDayKey: snap.oldestOccurredAt ? pacificDayKey(snap.oldestOccurredAt) : null,
    });
    if (r) reminders.push(r);
  } catch (e) {
    result.notes.push(
      `POS exception planner failed: ${e instanceof Error ? e.message : "unknown error"}`,
    );
  }

  // 4) books-40c: wage-order deadlines - the twenty-day answer (RCW
  //    26.18.110(1)) and the sixty-day continuing lien (RCW 6.27.350(1)).
  //
  //    THIS IS THE HALF THAT WAS MISSING. books-38 computed both deadlines
  //    correctly and showed them on the entry form while Michael typed a new
  //    order, and then nothing ever evaluated them again. Correct arithmetic
  //    wired to nothing is not a safeguard (standing rule 50). Adding a fourth
  //    planner here - rather than building a second notifier somewhere else -
  //    means these deadlines inherit everything this engine already does:
  //    dedupe against compliance_reminder_log, email via Resend, Web Push,
  //    urgency, and the deep-link override. Standing rule 25: extend, do not
  //    duplicate.
  //
  //    Own try/catch, like the three above, so a payroll read that fails at
  //    4 a.m. cannot take the CCRS and LIQ-1295 deadline reminders down with
  //    it. Those have their own penalties and must not share a fate.
  try {
    const snap = await loadWageOrderWatchSnapshot();
    for (const r of planWageOrderReminders(todayIso, snap.orders)) {
      reminders.push(r);
    }
    // A row we could not interpret is a legal obligation nobody is watching.
    // It goes in the run notes rather than being silently dropped, because
    // "no reminders planned" must never be able to mean "we could not read
    // the table" (rule 64a: detection is not explanation).
    for (const u of snap.unreadable) {
      result.notes.push(`Wage order not understood, so NOT watched - ${u}`);
    }
  } catch (e) {
    result.notes.push(
      `Wage order watch planner failed: ${e instanceof Error ? e.message : "unknown error"}`,
    );
  }

  // 5) books-90 (PR D): large entries sitting unapproved in the books.
  //
  //    THE HALF books-89 LEFT UNDONE, AND SAID SO. Michael asked for the
  //    $5,000 block off and the $5,000 FLAG kept: "I liked it because it flags
  //    large purchases, but I regularly have over 5k invoices, so I want to be
  //    notified about it, then it needs to allow me to approve it." Migration
  //    0211 removed the block and left the flag computing correctly in the
  //    database, where nobody could see it. A warning nobody is told is not a
  //    warning. He then chose the channel himself: "We have an email push
  //    feature built for the compliance calendar... Let's use it to send me an
  //    email about it."
  //
  //    So it rides this engine rather than growing a second notifier, and
  //    inherits dedupe, Resend email, Web Push, urgency and the deep link for
  //    free (standing rule 25: extend, do not duplicate).
  //
  //    Own try/catch, like the four above: a books read that fails at 4 a.m.
  //    must not take the CCRS and wage-order deadlines down with it.
  try {
    const draftRead = await loadUnapprovedDrafts();
    if (!draftRead.ok) {
      // Rule 46: a failed read is NOT an empty result. Staying silent here
      // would tell Michael "no large entries" when the truth is "I could not
      // look" - the exact inversion this rule exists to prevent.
      result.notes.push(
        `Large-entry check could not run, so NO email was sent about it - ${
          draftRead.message ?? "unknown error"
        }`,
      );
    } else {
      const notice = planLargeDraftNotice(todayIso, draftRead.drafts);
      if (notice) reminders.push(notice);
      if (draftRead.unreadable > 0) {
        result.notes.push(
          `${draftRead.unreadable} draft entr${
            draftRead.unreadable === 1 ? "y" : "ies"
          } could not be totalled, so ${
            draftRead.unreadable === 1 ? "it was" : "they were"
          } NOT judged against the threshold.`,
        );
      }
    }
  } catch (e) {
    result.notes.push(
      `Large-entry planner failed: ${e instanceof Error ? e.message : "unknown error"}`,
    );
  }

  // 6) R40 - the ACH calendar: monthly statement check, quarterly Nacha rule
  //    watch, yearly reviews, the one-time Timberland / fraud-procedure /
  //    LlamaParse tasks, and payee authorization reviews. Pure planning lives
  //    in ach-calendar-core (self-tested); this block only gathers facts.
  //    Own try/catch like the five above. Rule 46: an unreadable done-map is
  //    NOT "nothing done" silently - it fails toward MORE reminders and says so.
  try {
    const { map, readError } = await getAchDoneMap();
    if (readError) {
      result.notes.push(
        `ACH calendar could not be read (${readError}), so every ACH task is treated as NOT done and reminders may repeat.`,
      );
    }
    let reviews = { overdue: 0, missingDate: 0 };
    try {
      const view = await opsPageView(todayIso);
      if (view.ready) {
        reviews = {
          overdue: view.reviews.filter((x) => x.status === "overdue").length,
          missingDate: view.reviews.filter((x) => x.status === "missing_date").length,
        };
      } else {
        result.notes.push("ACH authorization reviews were not checked: the ACH tables are not ready yet.");
      }
    } catch (e) {
      result.notes.push(
        `ACH authorization reviews could not be read, so they were NOT judged - ${e instanceof Error ? e.message : "unknown error"}`,
      );
    }
    const entries = evaluateAchCalendar(todayIso, map, { llamaParseConfigured: isLlamaParseConfigured() });
    reminders.push(...planAchCalendarReminders(todayIso, entries, reviews));
  } catch (e) {
    result.notes.push(
      `ACH calendar planner failed: ${e instanceof Error ? e.message : "unknown error"}`,
    );
  }

  // 7) R41 S5 - Timberland deadlines (Schedule A: uploaded AND approved 2
  //    banking days before the effective date, by 4:00 pm Pacific). For every
  //    file still released/uploaded: a morning reminder on its deadline day,
  //    and one critical note if the deadline passed while it is still not
  //    bank_approved. The 1 pm pass is its own cron
  //    (/api/cron/ach-deadline-1pm). Own try/catch; an unreadable ledger is
  //    reported, never treated as "nothing due" (rule 46).
  try {
    const open = await readOpenFilesForDeadlines(todayIso);
    if (!open.ok) {
      result.notes.push(`Timberland deadline reminders: the ACH files could not be read (${open.error}). Check Banking > ACH files by hand today.`);
    } else {
      for (const d of planDeadlineReminders(todayIso, open.files)) {
        reminders.push({ ...d, weekKey: null, linkPath: "/admin/settings/banking/operations", linkLabel: "Open ACH files", footnote: "Timberland cutoff: 4:00 pm Pacific, 2 banking days before the effective date (Schedule A). Our target is 3:30 pm." });
      }
    }
  } catch (e) {
    result.notes.push(
      `Timberland deadline planner failed: ${e instanceof Error ? e.message : "unknown error"}`,
    );
  }

  // 8) R-3 - DOR Combined Excise Tax Return (monthly, due the 25th rolled to
  //    the next business day; 9% late penalty, RCW 82.32.090(1)). "Filed" is
  //    the S-18 calendar's done map; an unreadable map reads as empty, so the
  //    reminder nags rather than going quiet. Own try/catch.
  try {
    const doneMap = await getDoneMap();
    const [ty, tm, td] = todayIso.split("-").map(Number);
    // 9) Form 941, WA quarterly, 940, W-2, 1099 and 1120-S ride the same map.
    for (const r of planReturnReminders({ y: ty, m: tm, d: td }, doneMap, obligationCtx)) {
      reminders.push({ ...r, weekKey: null, linkLabel: "Open the compliance calendar", footnote: "The calendar has a button to the screen that prepares this return. Mark it done there once it is filed." });
    }
    for (const r of planDorExciseReminders({ y: ty, m: tm, d: td }, doneMap)) {
      reminders.push({ ...r, weekKey: null, linkLabel: "Open the compliance calendar", footnote: "File and pay in My DOR (secure.dor.wa.gov). Then mark the month done on the compliance calendar." });
    }
  } catch (e) {
    result.notes.push(
      `DOR and payroll return planner failed: ${e instanceof Error ? e.message : "unknown error"}`,
    );
  }

  result.planned = reminders.length;
  if (reminders.length === 0) {
    result.notes.push("Nothing due today — no reminders planned.");
    return result;
  }

  // 3) Dedupe against the send log.
  const sentBefore = await alreadySent(reminders.map((r) => r.dedupeKey));

  const emailOn = isEmailConfigured();
  const pushOn = isPushConfigured();
  if (!emailOn && !pushOn) {
    result.unsent = reminders.length;
    result.notes.push(
      "No notification channel configured (set RESEND_API_KEY/ORDER_EMAIL_FROM/ORDER_STAFF_EMAILS and/or VAPID keys). Reminders NOT logged so they fire once a channel exists.",
    );
    return result;
  }

  // 4) Send sequentially (tiny volume; keeps logs ordered and providers happy).
  for (const r of reminders) {
    if (sentBefore.has(r.dedupeKey)) {
      result.deduped += 1;
      continue;
    }

    const channels: string[] = [];
    const recipients: string[] = [];

    if (emailOn) {
      const ok = await sendReminderEmail(r);
      if (ok) {
        channels.push("email");
        recipients.push(...staffEmails());
      }
    }
    if (pushOn) {
      const count = await sendPushToAll({
        title: r.subject,
        body: r.body,
        url: r.linkPath ?? COMMAND_CENTER_PATH,
        tag: r.dedupeKey,
      });
      if (count > 0) {
        channels.push("push");
        recipients.push(`${count} push subscription(s)`);
      }
    }

    if (channels.length === 0) {
      // Both channels attempted and failed — do NOT log, so the next run retries.
      result.unsent += 1;
      result.notes.push(`Send failed for ${r.dedupeKey}; will retry next run.`);
      continue;
    }

    await logReminder(r, channels.join("+"), recipients.join(", "));
    result.sent += 1;
  }

  return result;
}
