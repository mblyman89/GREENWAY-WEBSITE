import "server-only";

/**
 * src/lib/accounting/excise-remit-service.ts   (BK6, bible F-03)
 *
 * Files the LCB excise payment for one return period as a DRAFT journal
 * (Dr 32000 / Cr 10200). Called after the owner saves a paid LIQ-1295 with a
 * confirmation on /admin/reports/excise. Drafts only (no template yet): a
 * person posts it from /admin/books/drafts after checking it against the bank
 * line. Idempotent on `excise-remit:YYYY-MM`.
 */

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { submitJournal } from "@/lib/accounting/posting-service";
import { planExciseRemit } from "@/lib/accounting/excise-remit-core";

export type ExciseRemitOutcome =
  | { readonly kind: "filed"; readonly journalId: string | null; readonly duplicate: boolean; readonly message: string }
  | { readonly kind: "skipped"; readonly code: string; readonly message: string }
  | { readonly kind: "failed"; readonly code: string; readonly message: string };

export async function fileExciseRemittance(year: number, month: number): Promise<ExciseRemitOutcome> {
  if (!isSupabaseServiceConfigured) {
    return { kind: "failed", code: "NOT_CONFIGURED", message: "Supabase is not configured, so nothing was filed." };
  }
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("excise_return_drafts")
    .select("report_year,report_month,payment_status,payment_confirmation,amount_paid_minor,paid_at")
    .eq("report_year", year)
    .eq("report_month", month)
    .maybeSingle();
  if (error || !data) {
    return { kind: "failed", code: "READ_FAILED", message: `The return could not be read, so nothing was filed${error ? `: ${error.message}` : "."}` };
  }
  const r = data as {
    report_year: number;
    report_month: number;
    payment_status: string | null;
    payment_confirmation: string | null;
    amount_paid_minor: number | string | null;
    paid_at: string | null;
  };
  const plan = planExciseRemit({
    reportYear: r.report_year,
    reportMonth: r.report_month,
    paymentStatus: r.payment_status,
    paymentConfirmation: r.payment_confirmation,
    amountPaidMinor: r.amount_paid_minor === null ? null : Number(r.amount_paid_minor),
    paidAt: r.paid_at,
  });
  if (!plan.ok) return { kind: "skipped", code: plan.code, message: plan.message };

  const res = await submitJournal(
    {
      entityCode: "greenway",
      journalDate: plan.journalDate,
      sourceKind: "excise",
      sourceRef: plan.sourceRef,
      memo: plan.memo,
      lines: plan.lines.map((l) => ({ accountCode: l.accountCode, amountCents: l.amountCents, costClass: "none", description: l.description })),
    },
    admin,
  );
  if (!res.ok) return { kind: "failed", code: res.code, message: res.message };
  return {
    kind: "filed",
    journalId: res.journalId,
    duplicate: res.outcome === "duplicate",
    message:
      res.outcome === "duplicate"
        ? "The excise payment was already in the books for this period."
        : "The excise payment was filed as a draft. Post it from Books → Drafts after checking the bank line.",
  };
}
