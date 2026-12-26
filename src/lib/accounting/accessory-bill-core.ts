/**
 * src/lib/accounting/accessory-bill-core.ts   (GW-053)
 *
 * A paper invoice for accessories or merch (Other Inventory) becomes one bill.
 *
 *   Dr 20200 Accessories / 20220 Greenway Merch   each line's cost
 *   Cr 30000 Accounts Payable                     the invoice total
 *
 * Selling a unit already debits cost of goods and credits the same account at
 * the unit's cost, so buying has to add to it. Until now nothing did, and
 * 20200 could only go down. Paying is a separate entry (vendor-pay:<id>).
 * Pure. Money in integer cents.
 *
 * DATE. The date on the paper. If that day is before these books start, or has
 * not come yet, the day the invoice was entered is used: that is when the
 * goods went on the shelf in this system. An invoice entered before the books
 * start is already inside the opening inventory and books nothing.
 */
import { ncRegisterCategory } from "@/lib/noncannabis/pos-catalog-core";

export const ACCESSORY_BILL_PREFIX = "nc-invoice:";
export const accessoryBillRef = (invoiceId: string): string => `${ACCESSORY_BILL_PREFIX}${invoiceId}`;
export const ACCESSORIES = "20200";
export const MERCH = "20220";
export const AP = "30000";
/** The start of the note a restock from an invoice leaves on the shelf record. */
export const INVOICE_NOTE = "Vendor invoice #";

export type AccessoryInvoice = {
  id: string;
  invoiceNumber: string;
  vendorName: string;
  invoiceDate: string;
  /** The Pacific day it was typed in. */
  enteredDay: string;
  totalCents: number;
  lines: { description: string; qty: number; unitCostCents: number; productType: string | null }[];
};

type Line = { accountCode: string; amountCents: number; description: string; costClass: "none" };
export type AccessoryBillPlan = { entityCode: "greenway"; journalDate: string; sourceKind: "purchase"; sourceRef: string; memo: string; lines: Line[] };
export type AccessoryBillResult = { kind: "bill"; plan: AccessoryBillPlan } | { kind: "nothing" | "refused"; message: string };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const usd = (c: number) => `$${(c / 100).toFixed(2)}`;
const tidy = (s: string) => s.replace(/\s+/g, " ").trim();

export function planAccessoryBill(i: AccessoryInvoice, booksStart: string): AccessoryBillResult {
  const who = `Invoice ${tidy(i.invoiceNumber)} from ${tidy(i.vendorName)}`;
  const refuse = (why: string): AccessoryBillResult => ({ kind: "refused", message: `${who}: ${why} Nothing was put in the books.` });
  if (!i.id || !tidy(i.invoiceNumber) || !tidy(i.vendorName)) return refuse("the number or the vendor is missing.");
  if (![i.invoiceDate, i.enteredDay, booksStart].every((d) => DAY.test(d))) return refuse("a date is missing.");
  if (i.enteredDay < booksStart) return { kind: "nothing", message: `${who} was entered before ${booksStart}, so it is inside the opening inventory.` };
  const by = new Map<string, { cents: number; units: number; label: string }>();
  let sum = 0;
  for (const l of i.lines) {
    if (!Number.isSafeInteger(l.qty) || l.qty <= 0 || !Number.isSafeInteger(l.unitCostCents) || l.unitCostCents < 0) return refuse(`"${tidy(l.description)}" has a quantity or cost that is not usable.`);
    if (l.productType === null) return refuse(`"${tidy(l.description)}" no longer has a product, so its account is not known.`);
    const merch = ncRegisterCategory(l.productType) === "merch";
    const code = merch ? MERCH : ACCESSORIES;
    const g = by.get(code) ?? { cents: 0, units: 0, label: merch ? "Merch" : "Accessories" };
    g.cents += l.qty * l.unitCostCents;
    g.units += l.qty;
    sum += l.qty * l.unitCostCents;
    by.set(code, g);
  }
  if (sum !== i.totalCents) return refuse(`its lines add to ${usd(sum)} but the invoice says ${usd(i.totalCents)}.`);
  if (sum === 0) return { kind: "nothing", message: `${who} is for ${usd(0)}, so there is nothing to book.` };
  return {
    kind: "bill",
    plan: {
      entityCode: "greenway",
      journalDate: i.invoiceDate >= booksStart && i.invoiceDate <= i.enteredDay ? i.invoiceDate : i.enteredDay,
      sourceKind: "purchase",
      sourceRef: accessoryBillRef(i.id),
      memo: `Bill \u2014 ${tidy(i.vendorName)} \u2014 invoice ${tidy(i.invoiceNumber)}`,
      lines: [
        ...[...by].filter(([, g]) => g.cents > 0).sort(([a], [b]) => a.localeCompare(b)).map(([accountCode, g]): Line => ({ accountCode, amountCents: g.cents, description: `${g.label} bought, ${g.units} unit${g.units === 1 ? "" : "s"}`, costClass: "none" })),
        { accountCode: AP, amountCents: -sum, description: `Accounts payable \u2014 ${tidy(i.vendorName)} invoice ${tidy(i.invoiceNumber)}`, costClass: "none" },
      ],
    },
  };
}

/** Stock typed in as "Received" with no invoice behind it: the shelf went up and the books did not. */
export function isReceivedByHand(a: { reason: string; note: string | null; qtyDelta: number }): boolean {
  return a.reason === "received" && a.qtyDelta > 0 && !(a.note ?? "").startsWith(INVOICE_NOTE);
}

export function __runAccessoryBillTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (c: boolean, m: string) => { if (c) passed += 1; else { failed += 1; console.error(`accessory-bill-core FAILED: ${m}`); } };
  const START = "2027-01-01";
  const line = (qty: number, unitCostCents: number, productType: string | null = "pipe") => ({ description: "Spoon pipe", qty, unitCostCents, productType });
  const inv = (o: Partial<AccessoryInvoice> = {}): AccessoryInvoice => ({ id: "i1", invoiceNumber: "GG-1", vendorName: "Glass  Guy", invoiceDate: "2027-01-05", enteredDay: "2027-01-06", totalCents: 3000, lines: [line(10, 300)], ...o });
  const amounts = (r: AccessoryBillResult) => (r.kind === "bill" ? r.plan.lines.map((l) => `${l.accountCode}:${l.amountCents}`).join() : r.kind);
  const day = (r: AccessoryBillResult) => (r.kind === "bill" ? r.plan.journalDate : r.kind);
  ok(amounts(planAccessoryBill(inv(), START)) === "20200:3000,30000:-3000", "ten at $3.00 add $30.00");
  const r = planAccessoryBill(inv(), START);
  ok(r.kind === "bill" && r.plan.sourceRef === "nc-invoice:i1" && r.plan.memo === "Bill \u2014 Glass Guy \u2014 invoice GG-1", "one reference per invoice, and a bill memo");
  ok(amounts(planAccessoryBill(inv({ totalCents: 5000, lines: [line(10, 300), line(1, 2000, "Apparel")] }), START)) === "20200:3000,20220:2000,30000:-5000", "shirts go to merch");
  ok(planAccessoryBill(inv({ totalCents: 2999 }), START).kind === "refused", "the lines must add to the total");
  ok(planAccessoryBill(inv({ lines: [line(10, 300, null)] }), START).kind === "refused", "a deleted product is not guessed");
  ok(planAccessoryBill(inv({ lines: [line(-1, 300)], totalCents: -300 }), START).kind === "refused", "no negative quantity");
  ok(planAccessoryBill(inv({ lines: [line(1, 0)], totalCents: 0 }), START).kind === "nothing", "a free sample books nothing");
  ok(day(planAccessoryBill(inv(), START)) === "2027-01-05", "the date on the paper");
  ok(day(planAccessoryBill(inv({ invoiceDate: "2026-12-20" }), START)) === "2027-01-06", "a December invoice entered in January");
  ok(day(planAccessoryBill(inv({ invoiceDate: "2027-02-01" }), START)) === "2027-01-06", "a date that has not come yet");
  ok(planAccessoryBill(inv({ enteredDay: "2026-12-30", invoiceDate: "2026-12-30" }), START).kind === "nothing", "entered before the books: inside the opening inventory");
  ok(isReceivedByHand({ reason: "received", note: null, qtyDelta: 3 }) && !isReceivedByHand({ reason: "received", note: "Vendor invoice #4 (X)", qtyDelta: 3 }) && !isReceivedByHand({ reason: "count", note: null, qtyDelta: 3 }), "stock received with no invoice");
  return { passed, failed };
}
