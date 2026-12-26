/**
 * src/lib/accounting/vendor-payment-journal-core.ts   (BK15, bible D-36)
 *
 * The journal for ONE recorded vendor payment (vendor_manifest_payments row,
 * written by the ACH / manual-pay screens). Pure.
 *
 *   Dr 30000 Accounts Payable     the amount applied to the manifest
 *   Cr 10200 Bank - Operating     (ach / wire / check / other)
 *   Cr 10100 Cash - Vault         (cash)
 *   Cr 33000 Credit Cards Payable (the shop card; GW-053)
 *
 * sourceKind "purchase", ref vendor-pay:<payment id>, so a second click is a
 * duplicate, never a second payment. The service only calls this when the
 * manifest's BILL journal (manifest:<number>) is already in the books, so AP is
 * never debited for a payable the ledger never recorded. A payment on an
 * accessory invoice (GW-053) works the same way; its bill is nc-invoice:<id>,
 * and the accounts payable line names it.
 *
 * Marriage (D-36): this entry IS the book side of the ACH debit. When the debit
 * shows up in Plaid, match it on /admin/books/bank to this journal; do NOT also
 * record it as a bank expense (that would double the cost).
 */

import { billLineText } from "@/lib/accounting/vendor-check-core";

export const AP = "30000";
export const BANK = "10200";
export const VAULT = "10100";
export const CARD = "33000";
export const BOOKS_CUTOVER = "2026-11-01";

export type VendorPaymentInput = {
  id: string;
  paidDate: string;
  amountCents: number;
  method: string;
  vendorName: string;
  manifestNumber: string;
  /** Set when this pays an accessory invoice: the reference of its bill. */
  invoiceBillKey?: string | null;
};

type Line = { accountCode: string; amountCents: number; description: string; costClass: string };
export type VendorPaymentPlan = {
  entityCode: "greenway";
  journalDate: string;
  sourceKind: "purchase";
  sourceRef: string;
  memo: string;
  lines: Line[];
};
export type VendorPaymentPlanResult = { ok: true; plan: VendorPaymentPlan } | { ok: false; code: string; message: string };

export function vendorPaymentSourceRef(id: string): string {
  return `vendor-pay:${id}`;
}

export function cashAccountForMethod(method: string): string {
  return method === "cash" ? VAULT : method === "card" ? CARD : BANK;
}

export function planVendorPayment(p: VendorPaymentInput): VendorPaymentPlanResult {
  if (!p.id) return { ok: false, code: "NO_PAYMENT", message: "That payment could not be read." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.paidDate)) return { ok: false, code: "NO_DATE", message: "The payment has no date." };
  if (p.paidDate < BOOKS_CUTOVER) return { ok: false, code: "BEFORE_CUTOVER", message: `Payments before ${BOOKS_CUTOVER} are inside the opening balance.` };
  if (!Number.isSafeInteger(p.amountCents) || p.amountCents <= 0) return { ok: false, code: "BAD_AMOUNT", message: "The payment amount must be more than zero." };
  const cash = cashAccountForMethod(p.method);
  const who = `${p.vendorName || "vendor"} ${p.invoiceBillKey ? "invoice" : "manifest"} ${p.manifestNumber}`;
  return {
    ok: true,
    plan: {
      entityCode: "greenway",
      journalDate: p.paidDate,
      sourceKind: "purchase",
      sourceRef: vendorPaymentSourceRef(p.id),
      memo: `Vendor payment (${p.method}) — ${who}`,
      lines: [
        { accountCode: AP, amountCents: p.amountCents, description: p.invoiceBillKey ? billLineText({ key: p.invoiceBillKey, ref: p.manifestNumber }) : `Pay down the bill for ${who}.`, costClass: "none" },
        { accountCode: cash, amountCents: -p.amountCents, description: `Paid by ${p.method}.`, costClass: "none" },
      ],
    },
  };
}
