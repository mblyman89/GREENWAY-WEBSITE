"use server";

/** BA-13: save one ESD or L&I rate notice. Books access, re-checked on the server, audited. */
import { revalidatePath } from "next/cache";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { recordAudit } from "@/lib/auth/audit";
import { NOTICE_AGENCIES, NOTICE_SPEC, checkNotice, splitInForce, type NoticeEntry } from "@/lib/payroll/rate-notice-core";
import { loadRateRegistry, saveRateNotice } from "@/lib/payroll/rate-notice-store";

export type SaveNoticeResult = { ok: true; message: string } | { ok: false; errors: string[] };

export async function saveRateNoticeAction(raw: NoticeEntry): Promise<SaveNoticeResult> {
  const session = await requireBooksAccess();
  if (!NOTICE_AGENCIES.includes(raw?.agency)) return { ok: false, errors: ["Pick which notice this is."] };
  const entry: NoticeEntry = {
    agency: raw.agency,
    rateYear: Number(raw.rateYear),
    total: String(raw.total ?? ""),
    partA: String(raw.partA ?? ""),
    partB: String(raw.partB ?? ""),
    noticeDate: String(raw.noticeDate ?? ""),
    correctionReason: String(raw.correctionReason ?? "").slice(0, 500),
    confirmed: raw.confirmed === true,
  };
  const loaded = await loadRateRegistry();
  if (!loaded.ok) return { ok: false, errors: [loaded.message] };
  if (loaded.note) return { ok: false, errors: [loaded.note] };
  // Newest revision first, so the first match is the one being corrected.
  const previous = loaded.notices.find((n) => n.agency === entry.agency && n.rateYear === entry.rateYear) ?? null;
  const check = checkNotice(entry, previous, splitInForce(loaded.registry, entry.agency, entry.rateYear - 1));
  if (!check.ok) return { ok: false, errors: check.errors };

  const saved = await saveRateNotice(check.notice, session.profile.id);
  if (!saved.ok) return { ok: false, errors: [saved.message] };
  await recordAudit({
    actorId: session.profile.id,
    action: "payroll.rate_notice.save",
    entityType: "payroll_rate_notice",
    entityId: `${check.notice.agency}-${check.notice.rateYear}-r${check.notice.revision}`,
    before: previous,
    after: check.notice,
  }).catch(() => {});
  for (const p of [
    "/admin/books/payroll-rates",
    "/admin/books/net-pay",
    "/admin/books/pay-run",
    "/admin/books/wa-quarterly",
    "/admin/books/payroll-setup",
  ]) {
    revalidatePath(p);
  }
  return { ok: true, message: `${NOTICE_SPEC[entry.agency].title} for ${entry.rateYear} is on file. Pay runs and Washington returns use it from now on.` };
}
