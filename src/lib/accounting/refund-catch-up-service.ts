import "server-only";
/**
 * The morning catch-up (GW-074, GW-045): draft every finished day's refunds
 * that has no entry, and re-post completed sales the books never got. Both use
 * the same functions the owner's buttons use, so there is one path. Refund
 * entries stay drafts for the owner; nothing is ever booked twice.
 */
import { draftRefundsForDay } from "@/lib/accounting/refund-posting-service";
import { REFUND_DAY_SOURCE_PREFIX } from "@/lib/accounting/refund-journal-core";
import { refundDaysWithoutEntry, type RefundDayGap, type RefundEvent } from "@/lib/accounting/refund-catch-up-core";
import { draftAccessoryBill, readAccessoryGaps } from "@/lib/accounting/accessory-bill-service";
import { draftCorrectionsForDay, readCorrectionDaysWithoutEntry } from "@/lib/accounting/inventory-corrections-service";
import { repostUnbooked } from "@/lib/accounting/unbooked-sales-store";
import { booksStartIso } from "@/lib/accounting/books-start";
import { auditRefundMinor } from "@/lib/pos/day-report-core";
import { pacificDayKey } from "@/lib/reports/timezone";
import { pagedAll } from "@/lib/supabase/chunked-in";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

type Admin = ReturnType<typeof createSupabaseAdminClient>;

/** Finished days that handed money back and have no refund entry. Throws when a read fails. */
export async function readRefundDaysWithoutEntry(admin: Admin = createSupabaseAdminClient(), today = pacificDayKey(new Date())): Promise<RefundDayGap[]> {
  const since = await booksStartIso(admin);
  const [voids, returns, refs] = await Promise.all([
    pagedAll<{ after_json: unknown; created_at: string }>(async (a, b) => {
      const { data, error } = await admin.from("audit_logs").select("id, after_json, created_at").eq("action", "register.sale_voided").gte("created_at", since).order("id").range(a, b);
      if (error) throw new Error(`voids could not be read: ${error.message}`);
      return data ?? [];
    }),
    pagedAll<{ refund_minor_units: number | null; created_at: string }>(async (a, b) => {
      const { data, error } = await admin.from("customer_returns").select("id, refund_minor_units, created_at").gte("created_at", since).order("id").range(a, b);
      if (error) throw new Error(`returns could not be read: ${error.message}`);
      return data ?? [];
    }),
    pagedAll<{ source_ref: string | null }>(async (a, b) => {
      const { data, error } = await admin.from("gl_journals").select("id, source_ref").like("source_ref", `${REFUND_DAY_SOURCE_PREFIX}:%`).order("id").range(a, b);
      if (error) throw new Error(`refund entries could not be read: ${error.message}`);
      return data ?? [];
    }),
  ]);
  const events: RefundEvent[] = [
    ...voids.map((v) => ({ day: pacificDayKey(new Date(v.created_at)), refundCents: auditRefundMinor(v.after_json) })),
    ...returns.map((r) => ({ day: pacificDayKey(new Date(r.created_at)), refundCents: Number(r.refund_minor_units) || 0 })),
  ];
  return refundDaysWithoutEntry(events, new Set(refs.map((r) => r.source_ref ?? "")), today);
}

export type BooksCatchUp = { ok: boolean; refundDays: number; refundsDrafted: number; correctionsDrafted: number; accessoryBillsDrafted: number; salesPosted: number; problems: string[] };

const MAX_DAYS = 40;

export async function catchUpBooks(): Promise<BooksCatchUp> {
  const out: BooksCatchUp = { ok: true, refundDays: 0, refundsDrafted: 0, correctionsDrafted: 0, accessoryBillsDrafted: 0, salesPosted: 0, problems: [] };
  try {
    const days = await readRefundDaysWithoutEntry();
    out.refundDays = days.length;
    for (const d of days.slice(0, MAX_DAYS)) {
      const r = await draftRefundsForDay(d.day);
      if (r.kind === "drafted") out.refundsDrafted += 1;
      else if (r.kind === "refused" || r.kind === "failed") out.problems.push(`Refunds ${d.day}: ${r.message}`.slice(0, 240));
    }
  } catch (e) {
    out.ok = false;
    out.problems.push(e instanceof Error ? e.message : "The refund catch-up failed.");
  }
  try {
    const r = await repostUnbooked({ max: 40 });
    out.salesPosted = r.posted;
    out.problems.push(...r.failed);
  } catch (e) {
    out.ok = false;
    out.problems.push(e instanceof Error ? e.message : "The sales catch-up failed.");
  }
  // GW-053: an accessory invoice whose bill was not written when it was saved.
  try {
    for (const inv of (await readAccessoryGaps()).invoices.slice(0, MAX_DAYS)) {
      const r = await draftAccessoryBill(inv.id);
      if (r.kind === "drafted") out.accessoryBillsDrafted += 1;
      else if (r.kind === "refused" || r.kind === "failed") out.problems.push(`Accessory invoice ${inv.label}: ${r.message}`.slice(0, 240));
    }
  } catch (e) {
    out.ok = false;
    out.problems.push(e instanceof Error ? e.message : "The accessory bill catch-up failed.");
  }
  // GW-078: after the sales, so a day's shortage sits beside the cost it caused.
  try {
    for (const day of (await readCorrectionDaysWithoutEntry()).slice(0, MAX_DAYS)) {
      const r = await draftCorrectionsForDay(day);
      if (r.kind === "drafted") out.correctionsDrafted += 1;
      else if (r.kind === "refused" || r.kind === "failed") out.problems.push(`Inventory ${day}: ${r.message}`.slice(0, 240));
    }
  } catch (e) {
    out.ok = false;
    out.problems.push(e instanceof Error ? e.message : "The inventory corrections catch-up failed.");
  }
  return out;
}
