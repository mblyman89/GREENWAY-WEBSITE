import "server-only";

/**
 * src/lib/accounting/wa-dor-service.ts   (BK10, bible F-02 / F-05)
 *
 * The I/O around wa-dor-core. Every entry is a DRAFT the owner posts from
 * Waiting to Post (rule 3: nothing here auto-posts).
 *
 *   previewMonth   -> the month's B&O lines (bo-tax-report: retail base from
 *                     the WA tax report, ATM surcharge from atm_settlements)
 *                     and the sales tax the POS collected, for the form.
 *   accrueBo       -> Dr 75040 / Cr 32200 per entity, sourceKind "accrual",
 *                     sourceRef bo-accrual:YYYY-MM:<entity> (idempotent).
 *   fileDorPayment -> the ACH to WA DOR. Greenway-only returns go through
 *                     submitJournal (sourceKind "bank", ref dor-remit:YYYY-MM).
 *                     Returns that include the ATM's B&O go through
 *                     submitIntercompanyPair so both books move or neither does.
 */

import { partialRefundNote } from "@/lib/tax/return-deductions-core";
import { submitJournal, submitIntercompanyPair } from "@/lib/accounting/posting-service";
import { planBoAccruals, planDorPayment, monthEnd } from "@/lib/accounting/wa-dor-core";
import { getBoTaxReport } from "@/lib/reports/bo-tax-report";
import { getWaTaxReport } from "@/lib/reports/wa-tax";
import { pacificWallTimeToUtcISO } from "@/lib/reports/timezone";

export type DorResult = { ok: true; message: string } | { ok: false; message: string };

export type MonthPreview = {
  label: string;
  retailingTaxCents: number;
  serviceTaxCents: number;
  /** After returns. */
  salesTaxCollectedCents: number;
  grossSalesCents: number;
  /** Returns, before tax: the deduction line on the DOR return. */
  returnsCents: number;
  returnsSalesTaxCents: number;
  problems: string[];
};

export async function previewMonth(year: number, month: number): Promise<MonthPreview> {
  const from = `${year}-${String(month).padStart(2, "0")}-01`;
  const to = monthEnd(year, month);
  const tax = await getWaTaxReport(pacificWallTimeToUtcISO(from, "start"), pacificWallTimeToUtcISO(to, "end"));
  const bo = await getBoTaxReport({ retailBaseCents: Math.max(0, tax.totalBaseMinor - tax.returns.baseMinor), fromDate: from, toDate: to });
  const pick = (c: string) => bo.lines.filter((l) => l.classification === c).reduce((s, l) => s + l.taxCents, 0);
  return {
    label: from.slice(0, 7),
    retailingTaxCents: pick("retailing"),
    serviceTaxCents: pick("service_and_other"),
    salesTaxCollectedCents: tax.salesTaxMinor - tax.returns.salesTaxMinor,
    grossSalesCents: tax.totalBaseMinor,
    returnsCents: tax.returns.baseMinor,
    returnsSalesTaxCents: tax.returns.salesTaxMinor,
    problems: [...bo.problems, ...[partialRefundNote(tax.returns)].filter((x): x is string => x !== null)],
  };
}

export async function accrueBo(year: number, month: number): Promise<DorResult> {
  const p = await previewMonth(year, month);
  const planned = planBoAccruals({ year, month, retailingTaxCents: p.retailingTaxCents, serviceTaxCents: p.serviceTaxCents });
  if (!planned.ok) return { ok: false, message: planned.message };
  if (planned.plans.length === 0) return { ok: false, message: `No B&O computed for ${p.label}. ${planned.skipped.join("; ")}` };
  const done: string[] = [];
  for (const plan of planned.plans) {
    const r = await submitJournal({
      entityCode: plan.entityCode,
      journalDate: plan.journalDate,
      sourceKind: "accrual",
      sourceRef: plan.sourceRef,
      memo: plan.memo,
      lines: plan.lines.map((l) => ({ ...l, costClass: "none" })),
    });
    if (!r.ok) return { ok: false, message: `${plan.entityCode}: ${r.message}${done.length ? ` (already filed: ${done.join(", ")})` : ""}` };
    done.push(`${plan.entityCode} ${r.outcome === "duplicate" ? "already in the books" : "drafted"}`);
  }
  const warn = p.problems.length ? ` Check: ${p.problems.join(" ")}` : "";
  return { ok: true, message: `B&O accrual ${p.label}: ${done.join(", ")}.${warn}` };
}

export async function fileDorPayment(input: {
  year: number;
  month: number;
  salesTaxCents: number;
  boGreenwayCents: number;
  boAtmCents: number;
  paidAt: string | null;
  confirmation: string | null;
}): Promise<DorResult> {
  const planned = planDorPayment(input);
  if (!planned.ok) return { ok: false, message: planned.message };
  const { plan } = planned;
  const lines = (ls: typeof plan.greenway.lines) => ls.map((l) => ({ ...l, costClass: "none" }));

  if (!plan.atm) {
    const r = await submitJournal({
      entityCode: "greenway",
      journalDate: plan.journalDate,
      sourceKind: "bank",
      sourceRef: plan.greenway.sourceRef,
      memo: plan.memo,
      lines: lines(plan.greenway.lines),
    });
    if (!r.ok) return { ok: false, message: r.message };
    return {
      ok: true,
      message: r.outcome === "duplicate" ? "This DOR payment is already in the books." : "DOR payment drafted. Post it from Waiting to Post, then match it to the bank line.",
    };
  }

  const r = await submitIntercompanyPair({
    ref: crypto.randomUUID(),
    journalDate: plan.journalDate,
    memo: plan.memo,
    entityA: "greenway",
    linesA: lines(plan.greenway.lines),
    sourceRefA: plan.greenway.sourceRef,
    entityB: "atm",
    linesB: lines(plan.atm.lines),
    sourceRefB: plan.atm.sourceRef,
    assumptionNote: "Greenway pays the ATM entity's B&O on the combined DOR return.",
  });
  if (!r.ok) return { ok: false, message: r.message };
  return { ok: true, message: "DOR payment drafted in both books (Greenway and ATM). Post both from Waiting to Post." };
}
