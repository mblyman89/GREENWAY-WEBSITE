/**
 * src/lib/accounting/freight-bill-core.ts   (BK16, bible D-34)
 *
 * Inbound freight / delivery charged for a purchase. Pure.
 *
 *   Dr 60800 Freight-In            cogs_direct (Reg. 1.471-3(b): part of what
 *                                  the goods cost, so 280E does not reach it)
 *   Cr 30000 Accounts Payable      owed to the carrier or vendor, OR
 *   Cr 10200 Bank                  already paid (match the debit on Bank matching;
 *                                  do not also record it as a bank expense)
 *
 * sourceKind "purchase", ref freight:<manifest or invoice>:<carrier slug>, so
 * the same charge cannot be booked twice. Outbound shipping is NOT this path
 * (76030, operating expense).
 */

export const FREIGHT_IN = "60800";
export const AP = "30000";
export const BANK = "10200";
export const BOOKS_CUTOVER = "2026-11-01";

export type FreightBillInput = { reference: string; carrier: string; billDate: string; amountCents: number; paidFrom?: "ap" | "bank" };
type Line = { accountCode: string; amountCents: number; description: string; costClass: string };
export type FreightPlan = { entityCode: "greenway"; journalDate: string; sourceKind: "purchase"; sourceRef: string; memo: string; lines: Line[] };
export type FreightPlanResult = { ok: true; plan: FreightPlan } | { ok: false; code: string; message: string };

const slug = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function freightSourceRef(reference: string, carrier: string): string {
  return `freight:${slug(reference)}:${slug(carrier)}`;
}

export function planFreightBill(i: FreightBillInput): FreightPlanResult {
  if (!slug(i.reference)) return { ok: false, code: "NO_REFERENCE", message: "Enter the manifest or invoice number the freight belongs to." };
  if (!slug(i.carrier)) return { ok: false, code: "NO_CARRIER", message: "Enter who charged the freight (carrier or vendor)." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(i.billDate)) return { ok: false, code: "NO_DATE", message: "Enter the date on the freight bill." };
  if (i.billDate < BOOKS_CUTOVER) return { ok: false, code: "BEFORE_CUTOVER", message: `Freight before ${BOOKS_CUTOVER} is inside the opening balance.` };
  if (!Number.isSafeInteger(i.amountCents) || i.amountCents <= 0) return { ok: false, code: "BAD_AMOUNT", message: "The freight amount must be more than zero." };
  const what = `${i.carrier.trim()} for ${i.reference.trim()}`;
  return {
    ok: true,
    plan: {
      entityCode: "greenway",
      journalDate: i.billDate,
      sourceKind: "purchase",
      sourceRef: freightSourceRef(i.reference, i.carrier),
      memo: `Freight-in — ${what}`,
      lines: [
        { accountCode: FREIGHT_IN, amountCents: i.amountCents, description: `Inbound freight, ${what} (inventoriable, Reg. 1.471-3(b)).`, costClass: "cogs_direct" },
        i.paidFrom === "bank"
          ? { accountCode: BANK, amountCents: -i.amountCents, description: `Paid to ${i.carrier.trim()} from the bank.`, costClass: "none" }
          : { accountCode: AP, amountCents: -i.amountCents, description: `Owed to ${i.carrier.trim()}.`, costClass: "none" },
      ],
    },
  };
}
