"use client";

/** BA-14: say what one bank line paid. The list holds only what this line could be. */
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { recordPayrollPaymentAction } from "@/app/admin/books/payroll-payments/actions";
import { Button, Field, Input, Select } from "@/components/admin/ui";
import type { PaymentChoice } from "@/lib/payroll/payroll-payment-core";

export function PayrollPaymentForm({
  transactionId,
  what,
  choices,
  suggestedId,
}: {
  transactionId: string;
  /** "2027-01-13, USATAXPYMT IRS, $4,512.10", so each control has its own name. */
  what: string;
  choices: readonly PaymentChoice[];
  suggestedId: string | null;
}) {
  const [choice, setChoice] = useState(suggestedId ?? "");
  const [confirmation, setConfirmation] = useState("");
  const [askPenalty, setAskPenalty] = useState(false);
  const [extraIsPenalty, setExtraIsPenalty] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const id = (f: string) => `pay-${transactionId}-${f}`;

  function save() {
    start(async () => {
      const r = await recordPayrollPaymentAction({ transactionId, choice, confirmation, extraIsPenalty });
      setResult(r);
      setAskPenalty(r.penaltyWouldFix === true);
      if (r.ok) router.refresh();
    });
  }

  return (
    <form
      className="mt-3 space-y-3"
      aria-label={`Record ${what}`}
      onSubmit={(ev) => {
        ev.preventDefault();
        save();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="What was it for?" htmlFor={id("for")}>
          <Select
            id={id("for")}
            value={choice}
            onChange={(e) => {
              setChoice(e.target.value);
              // The tick was for the old choice.
              setAskPenalty(false);
              setExtraIsPenalty(false);
              setResult(null);
            }}
          >
            <option value="">Choose one</option>
            {choices.map((c) => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </Select>
        </Field>
        <Field label="Confirmation number (optional)" htmlFor={id("conf")} help="From the EFTPS or state receipt, so you can find the proof later.">
          <Input id={id("conf")} maxLength={40} autoComplete="off" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} />
        </Field>
      </div>
      {askPenalty ? (
        <label className="flex items-center gap-2 text-sm text-[var(--admin-text)]">
          <input type="checkbox" checked={extraIsPenalty} onChange={(e) => setExtraIsPenalty(e.target.checked)} />
          The extra is a penalty or interest.
        </label>
      ) : null}
      <Button type="submit" variant="save" size="sm" disabled={pending || choice === "" || result?.ok === true}>
        {pending ? "Saving..." : "Record this payment"}
      </Button>
      {result ? (
        <p role="status" className={`text-sm ${result.ok ? "text-emerald-300" : "text-[var(--admin-danger)]"}`}>{result.message}</p>
      ) : null}
    </form>
  );
}
