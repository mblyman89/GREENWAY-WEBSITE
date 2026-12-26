"use server";

/** BA-13: save one ESD or L&I rate notice. Books access, re-checked on the server, audited. */
import { revalidatePath } from "next/cache";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { recordAudit } from "@/lib/auth/audit";
import { NOTICE_AGENCIES, NOTICE_SPEC, checkNotice, splitInForce, type NoticeEntry } from "@/lib/payroll/rate-notice-core";
import { saveOfficerChoice } from "@/lib/payroll/officer-coverage-store";
import { loadRateRegistry, saveRateNotice } from "@/lib/payroll/rate-notice-store";

export type SaveNoticeResult = { ok: true; message: string } | { ok: false; errors: string[] };

function refreshRateScreens() {
  for (const p of ["/admin/books/payroll-rates", "/admin/books/net-pay", "/admin/books/pay-run", "/admin/books/wa-quarterly", "/admin/books/payroll-setup"]) {
    revalidatePath(p);
  }
}

/** GW-101: what ESD said about covering the officers. */
export async function saveOfficerCoverageAction(form: FormData): Promise<SaveNoticeResult> {
  const session = await requireBooksAccess();
  const text = (k: string) => String(form.get(k) ?? "");
  const saved = await saveOfficerChoice({
    covered: text("covered"),
    officerIds: form.getAll("officer").map(String),
    fromPayday: text("fromPayday"),
    answerDate: text("answerDate"),
    answer: text("answer"),
    actorId: session.profile.id,
    actorName: session.profile.full_name ?? session.email,
  });
  if (!saved.ok) return { ok: false, errors: [saved.message] };
  await recordAudit({
    actorId: session.profile.id,
    action: "payroll.officer_coverage.set",
    entityType: "payroll_officer_coverage",
    entityId: saved.fromPayday,
    after: { covered: saved.covered, officerIds: saved.officerIds, fromPayday: saved.fromPayday, answerDate: saved.answerDate, answer: saved.answer },
  }).catch(() => {});
  refreshRateScreens();
  return { ok: true, message: `Saved. Officers are ${saved.covered ? "charged" : "not charged"} state unemployment tax starting with the ${saved.fromPayday} payday.` };
}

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
  refreshRateScreens();
  return { ok: true, message: `${NOTICE_SPEC[entry.agency].title} for ${entry.rateYear} is on file. Pay runs and Washington returns use it from now on.` };
}
