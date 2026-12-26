"use client";

/**
 * GW-095: the total printed on the vendor's invoice, typed next to Finalize.
 * Shows the difference from the lines as it is typed; the server checks again.
 */
import { useState } from "react";
import { invoiceTotalDifference, invoiceTotalPrefill, parseInvoiceTotal, type InvoiceTotalFacts } from "@/lib/inventory/invoice-total-check-core";

export function InvoiceTotalField({ facts }: { facts: InvoiceTotalFacts }) {
  const [text, setText] = useState(invoiceTotalPrefill(facts.printedTotalMinor));
  const cents = parseInvoiceTotal(text);
  const difference = cents === null ? null : invoiceTotalDifference(cents, facts);
  return (
    <div className="flex flex-col gap-1 text-xs text-[var(--admin-text-muted)]" data-testid="invoice-total-field">
      <label className="flex items-center gap-2">
        Total printed on the invoice $
        <input
          type="text"
          inputMode="decimal"
          name="invoice_total"
          required
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="0.00"
          className="w-28 rounded-[var(--admin-radius)] border border-[var(--admin-border)] bg-[var(--admin-surface-2)] px-3 py-1.5 text-sm text-[var(--admin-text)] focus:border-[var(--admin-accent)] focus:outline-none"
        />
      </label>
      {difference && (
        <label className="flex max-w-md items-start gap-2 text-[var(--admin-orange)]">
          <input key={difference} type="checkbox" name="invoice_total_differs" value="1" required className="mt-0.5" />
          <span>{difference} Tick to go on: I checked the count and the invoice.</span>
        </label>
      )}
    </div>
  );
}
