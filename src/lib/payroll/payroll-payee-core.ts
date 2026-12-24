/**
 * src/lib/payroll/payroll-payee-core.ts   (BA-14)
 *
 * WHICH BANK LINES ARE PAYROLL MONEY, and the reference a recorded one carries.
 * Small and free of the tax engines on purpose: the bank screens, the vendor
 * rules and the matcher all ask these two questions and nothing else.
 *
 * Michael, verbatim: "Always reuse, never build duplicate logic."
 */
import { normalizeMerchant } from "@/lib/accounting/expense-classification-core";

export const PAYMENT_REF_PREFIX = "payroll-payment:";

export const PAYMENT_KINDS = ["net_pay", "federal_941", "futa", "wa_esd", "wa_pfml_cares", "wa_lni", "child_support", "owner_tax"] as const;
export type PaymentKind = (typeof PAYMENT_KINDS)[number];

/** payroll-payment:<kind>:<payday, quarter or sage2026>:<bank line id> */
export function buildPaymentRef(kind: PaymentKind, target: string, transactionId: string): string {
  return `${PAYMENT_REF_PREFIX}${kind}:${target}:${transactionId}`;
}

export function parsePaymentRef(ref: string | null | undefined): { kind: PaymentKind; target: string; transactionId: string } | null {
  if (!ref?.startsWith(PAYMENT_REF_PREFIX)) return null;
  const [k, target, transactionId, ...rest] = ref.slice(PAYMENT_REF_PREFIX.length).split(":");
  const kind = PAYMENT_KINDS.find((p) => p === k);
  return kind && target && transactionId && rest.length === 0 ? { kind, target, transactionId } : null;
}

/**
 * The agency a bank line paid, or null. Read from the bank's own text first:
 * the feed renames these payees ("Elfi" is L&I, "Family Med 101" is Paid Leave).
 */
export function paymentKindFromBankText(name: string | null, merchant: string | null = null): PaymentKind | null {
  const n = normalizeMerchant(`${name ?? ""} ${merchant ?? ""}`);
  if (/\bUSATAXPYMT\b|\bEFTPS\b|\bINTERNAL REVENUE SERVICE\b|^IRS\b/.test(n)) return "federal_941";
  if (/\bDSHS\b|\bCHILD SUPPORT\b/.test(n)) return "child_support";
  if (/\bPAID FAMILY\b|\bFAMILY MED\b|\bWA CARES\b|\bCARES OF WASHINGTON\b/.test(n)) return "wa_pfml_cares";
  if (/\bL I ELF\b|\bLABOR (AND )?INDUSTRIES\b/.test(n)) return "wa_lni";
  if (/\bESD\b|\bEMPLOYMENT SECURITY\b/.test(n)) return "wa_esd";
  return null;
}
