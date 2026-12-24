"use client";

/**
 * BoRatesForm - the two Washington B&O rates (Settings -> Tax).
 *
 * Owner: "give me a way to enter the rate I use somewhere appropriate in the
 * back office." Entered as the decimal DOR prints on the return (0.004710),
 * stored in millionths (migration 0381, bo-tax-core.ts). Reports -> Tax uses
 * them for the Retailing line (store sales) and the Service and Other
 * Activities line (ATM surcharge income).
 */
import { useTransition } from "react";
import { Button, Card, CardHeader, Field, Input } from "@/components/admin/ui";
import { useToast } from "@/components/admin/ux";
import { saveBoRatesAction } from "@/app/admin/settings/actions";

const toDecimal = (millionths: number) => (millionths / 1_000_000).toFixed(6);

export function BoRatesForm({
  retailing,
  service,
  fromDefaults,
}: {
  retailing: number;
  service: number;
  fromDefaults: boolean;
}) {
  const { toast } = useToast();
  const [pending, start] = useTransition();

  function onSave(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    start(async () => {
      const res = await saveBoRatesAction(fd);
      toast(res.ok ? { tone: "success", message: "B&O rates saved." } : { tone: "error", message: res.error ?? "Couldn't save B&O rates." });
    });
  }

  return (
    <form onSubmit={onSave}>
      <Card>
        <CardHeader
          title="B&O tax rates (Washington DOR)"
          subtitle="Business & Occupation tax is Greenway's own tax on gross receipts (an expense, not collected from customers). Enter each rate exactly as it is printed on your DOR excise tax return."
        />
        <div className="grid gap-4 p-5 pt-0 sm:grid-cols-2">
          <Field label="Retailing rate" help="Applies to in-store sales (cannabis and non-cannabis). Filed rate: 0.004710 through 12/31/2026, 0.005000 from 1/1/2027 (ESSB 2081). Change it on 1/1/2027.">
            <Input name="boRetailing" type="number" step="0.000001" min="0" max="0.1" defaultValue={toDecimal(retailing)} />
          </Field>
          <Field
            label="Service and Other Activities rate"
            help="Applies to ATM surcharge income (surcharge only, never withdrawal cash). Filed rate: 0.015000 (Less Than $1,000,000 in the Prior Year)."
          >
            <Input name="boService" type="number" step="0.000001" min="0" max="0.1" defaultValue={toDecimal(service)} />
          </Field>
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-[var(--admin-border)] px-5 py-3">
          <p className="text-xs text-[var(--admin-text-faint)]">
            {fromDefaults
              ? "Showing the filed defaults. Save once after migration 0381 is applied to store your rates."
              : "Used by Reports \u2192 Tax for the B&O lines."}
          </p>
          <Button type="submit" disabled={pending}>
            {pending ? "Saving\u2026" : "Save B&O rates"}
          </Button>
        </div>
      </Card>
    </form>
  );
}
