/**
 * src/lib/inventory/invoice-total-check-core.ts  (GW-095)
 *
 * The total printed on the vendor's invoice, checked against the lines at
 * Finalize. Before this, a total the system could not read (or read as $0.00)
 * was replaced by the bill's own amount, so the bill was compared with itself
 * and always "matched". Now a person reads the total off the paper, and any
 * difference has to be seen and confirmed before the delivery goes on.
 *
 * The delivery is never blocked by a difference: refused lines, short counts,
 * freight and mistakes on the invoice are all real. A confirmed difference
 * leaves the bill as a draft for a person (vendor-bill-core).
 *
 * PURE: no I/O. Money in integer cents.
 */
import { formatUsdCents, parseSignedMoney } from "@/lib/inventory/invoice-adjustments-core";

/** Timeline event that marks a total a person typed (a re-read never replaces it). */
export const INVOICE_TOTAL_TYPED_EVENT = "invoice_total_typed";

export type InvoiceTotalFacts = {
  /** Lines going in, at the counted quantity, samples and refused lines left out. */
  linesMinor: number;
  /** Credits that count (<= 0): printed in words, or added by hand. */
  creditMinor: number;
  /** Lines going in with no cost yet. */
  unpriced: number;
  /** Lines going in that the vendor bills for (priced or not). */
  billedLines: number;
  /** The total on file, or null when none was read. */
  printedTotalMinor: number | null;
  /** Stock moved over from the old system: it is never billed. */
  migrationStock: boolean;
};

/** What the bill will come to. */
export function expectedInvoiceMinor(f: InvoiceTotalFacts): number {
  return Math.max(0, f.linesMinor + Math.min(0, f.creditMinor));
}

/** Is there an invoice to read a total from? */
export function invoiceTotalRequired(f: InvoiceTotalFacts): boolean {
  if (f.migrationStock || f.billedLines === 0) return false;
  return f.unpriced > 0 || expectedInvoiceMinor(f) > 0;
}

/** Text to start the box with: a total that was really read, else empty. */
export function invoiceTotalPrefill(printedTotalMinor: number | null): string {
  return printedTotalMinor !== null && printedTotalMinor > 0 ? (printedTotalMinor / 100).toFixed(2) : "";
}

/** The typed total in cents, or null when it is not a usable amount. */
export function parseInvoiceTotal(text: string | null | undefined): number | null {
  const cents = parseSignedMoney(String(text ?? ""));
  return cents !== null && Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}

/** Plain words for a difference, or null when the figures agree or cannot be compared. */
export function invoiceTotalDifference(typedMinor: number, f: Pick<InvoiceTotalFacts, "linesMinor" | "creditMinor" | "unpriced">): string | null {
  if (f.unpriced > 0) return null;
  const expected = Math.max(0, f.linesMinor + Math.min(0, f.creditMinor));
  const gap = typedMinor - expected;
  if (gap === 0) return null;
  return `The invoice says ${formatUsdCents(typedMinor)}. The lines you are taking in come to ${formatUsdCents(expected)}${f.creditMinor < 0 ? " after credits" : ""}. The invoice is ${formatUsdCents(Math.abs(gap))} ${gap > 0 ? "more" : "less"}.`;
}

export type InvoiceTotalVerdict =
  | { ok: true; totalMinor: number | null; difference: string | null }
  | { ok: false; code: "invoice_total" | "invoice_total_differs" };

/** The server's decision at Finalize. */
export function checkInvoiceTotal(input: { facts: InvoiceTotalFacts; typed: string | null; confirmed: boolean }): InvoiceTotalVerdict {
  if (!invoiceTotalRequired(input.facts)) return { ok: true, totalMinor: null, difference: null };
  const cents = parseInvoiceTotal(input.typed);
  if (cents === null) return { ok: false, code: "invoice_total" };
  const difference = invoiceTotalDifference(cents, input.facts);
  if (difference && !input.confirmed) return { ok: false, code: "invoice_total_differs" };
  return { ok: true, totalMinor: cents, difference };
}

export function __runInvoiceTotalCheckTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (c: boolean, m: string) => {
    if (c) passed += 1;
    else {
      failed += 1;
      console.error("FAIL:", m);
    }
  };
  const f: InvoiceTotalFacts = { linesMinor: 145782, creditMinor: 0, unpriced: 0, billedLines: 3, printedTotalMinor: 0, migrationStock: false };
  const go = (typed: string | null, confirmed = false, facts = f) => checkInvoiceTotal({ facts, typed, confirmed });
  ok(invoiceTotalRequired(f), "a billed delivery needs a total");
  ok(!invoiceTotalRequired({ ...f, migrationStock: true }), "moved-over stock does not");
  ok(!invoiceTotalRequired({ ...f, billedLines: 0, linesMinor: 0 }), "all refused or all samples does not");
  ok(!invoiceTotalRequired({ ...f, linesMinor: 0 }), "free goods do not");
  ok(invoiceTotalRequired({ ...f, linesMinor: 0, unpriced: 1 }), "an unpriced line still does");
  ok(invoiceTotalPrefill(0) === "" && invoiceTotalPrefill(null) === "" && invoiceTotalPrefill(297961) === "2979.61", "$0.00 is not a total that was read");
  const empty = go("");
  ok(!empty.ok && empty.code === "invoice_total", "empty is refused");
  ok(!go("0").ok && !go("-5").ok && !go("abc").ok && !go(null).ok, "zero, negative and words are refused");
  const same = go("$1,457.82");
  ok(same.ok && same.totalMinor === 145782 && same.difference === null, "agreeing total goes straight on");
  const diff = go("1450.00");
  ok(!diff.ok && diff.code === "invoice_total_differs", "a difference needs the tick");
  const conf = go("1450.00", true);
  ok(conf.ok && conf.totalMinor === 145000 && conf.difference !== null && conf.difference.includes("$7.82 less"), "a confirmed difference goes on and is described");
  ok(!go("1457.81").ok, "one cent counts");
  const cr = go("1400.00", false, { ...f, creditMinor: -5782 });
  ok(cr.ok && cr.difference === null, "credits are taken off first");
  const un = go("99.00", false, { ...f, unpriced: 1 });
  ok(un.ok && un.difference === null, "no comparison while a cost is missing");
  return { passed, failed };
}
