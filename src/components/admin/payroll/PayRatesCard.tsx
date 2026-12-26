"use client";

/** GW-140: give one or more people a new hourly rate from a chosen day. */
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { saveRaisesAction, type RateSaveResult } from "@/app/admin/books/payroll-setup/rate-actions";
import { Button, Card, CardHeader, Field, Input } from "@/components/admin/ui";
import type { PayRateBoard } from "@/lib/payroll/pay-rate-store";

const usd = (milliCents: number | null) => (milliCents === null ? "none" : `$${(milliCents / 100_000).toFixed(4).replace(/0{1,2}$/, "")}`);

export function PayRatesCard({ board }: { board: PayRateBoard }) {
  const low = board.people.filter((p) => p.under !== null);
  const [startsOn, setStartsOn] = useState(low[0]?.under?.day ?? "");
  const [note, setNote] = useState("");
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [result, setResult] = useState<RateSaveResult | null>(null);
  const [pending, go] = useTransition();
  const router = useRouter();
  const rows = board.people.flatMap((p) => ((typed[p.id] ?? "").trim() ? [{ id: p.id, rate: typed[p.id].trim() }] : []));

  function save() {
    go(async () => {
      const res = await saveRaisesAction({ rows, startsOn, note });
      setResult(res);
      if (res.ok) setTyped({});
      router.refresh();
    });
  }

  if (board.people.length === 0) return <p className="text-sm text-[var(--admin-text-muted)]">Nobody is on an hourly rate yet.</p>;
  return (
    <Card>
      <CardHeader
        title="Hourly rates"
        subtitle={low.length === 0 ? "Everybody is at or above the Washington minimum wage." : `${low.length} ${low.length === 1 ? "person needs" : "people need"} a raise to stay at the Washington minimum wage.`}
      />
      <p className="mt-2 text-sm text-[var(--admin-text-muted)]">
        Pick the first day of the new rate and type the rate only for the people who get one. Days before it are paid at the old rate. To fix a rate typed wrong, use the same start day.
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field label="First day of the new rate">
          <Input type="date" value={startsOn} onChange={(e) => { setStartsOn(e.target.value); setResult(null); }} />
        </Field>
        <Field label="Why (optional)">
          <Input value={note} placeholder="Minimum wage went up" onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
      <div className="mt-4 space-y-3">
        {board.people.map((p) => {
          const next = p.rates[p.rates.length - 1];
          return (
            <div key={p.id} className="grid items-center gap-2 border-t border-[var(--admin-border)] pt-3 sm:grid-cols-[1.4fr_2fr_8rem]">
              <span className="text-sm text-[var(--admin-text)]">{p.name}</span>
              <span className="text-sm text-[var(--admin-text-muted)]">
                {usd(p.todayMilliCents)} an hour now{next.startsOn > board.today ? `, ${usd(next.milliCents)} from ${next.startsOn}` : ""}
                {p.under ? <span className="block text-xs text-[var(--admin-orange)]">Needs at least {usd(p.under.minimumMilliCents)} from {p.under.day}</span> : null}
              </span>
              <Input aria-label={`New hourly rate for ${p.name}`} inputMode="decimal" placeholder="New rate" value={typed[p.id] ?? ""} onChange={(e) => { setTyped((t) => ({ ...t, [p.id]: e.target.value })); setResult(null); }} />
            </div>
          );
        })}
      </div>
      <div className="mt-4">
        <Button type="button" onClick={save} disabled={pending || rows.length === 0 || !startsOn}>
          {pending ? "Saving…" : `Save ${rows.length} new ${rows.length === 1 ? "rate" : "rates"}`}
        </Button>
      </div>
      {result ? (
        <div role="status" className={`mt-3 text-sm ${result.ok ? "text-[var(--admin-green)]" : "text-[var(--admin-danger)]"}`}>
          {result.lines.map((l) => <p key={l}>{l}</p>)}
        </div>
      ) : null}
    </Card>
  );
}
