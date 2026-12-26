/**
 * GW-084. Who may start a scheduled job by hand.
 *
 * The job routes used to accept any signed-in staff member. A job can send
 * mail, move inventory or build a bank file, so it now takes the same
 * permission as the settings screens (owner and admin), and it is logged.
 */
import "server-only";
import { recordAudit } from "@/lib/auth/audit";
import { can } from "@/lib/auth/roles";
import { getStaffSession, type StaffSession } from "@/lib/auth/session";

export async function getJobStarterSession(req: { readonly url: string }): Promise<StaffSession | null> {
  const session = await getStaffSession();
  if (!session || !can(session.profile.role, "settings.manage")) return null;
  await recordAudit({
    actorId: session.userId, actorEmail: session.email, action: "cron.started_by_hand", entityType: "cron", entityId: new URL(req.url).pathname,
  });
  return session;
}
