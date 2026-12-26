"use client";

/** GW-149, GW-150: the names W-2s are filed under, and an owner's health premium. */
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { saveOwnerLinkAction, savePremiumAction, saveW2NamesAction, type W2SaveResult } from "@/app/admin/books/payroll-setup/w2-actions";
import { Button, Card, CardHeader, Field, Input, Select } from "@/components/admin/ui";
import type { W2Board } from "@/lib/payroll/w2-identity-store";

function Said({ result }: { result: W2SaveResult | null }) {
  if (!result) return null;
  return (
    <div role="status" className={`mt-3 text-sm ${result.ok ? "text-[var(--admin-green)]" : "text-[var(--admin-danger)]"}`}>
      {result.lines.map((l) => (
        <p key={l}>{l}</p>
      ))}
    </div>
  );
}

const money = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`;

export function NamesForW2Card({ board }: { board: W2Board }) {
  // A name not on file yet starts from the display name, unticked. It is only a start.
  const start = () =>
    board.people.map((p) => {
      const [first = "", ...rest] = p.displayName.split(" ");
      return { id: p.id, shown: p.displayName, onFile: p.last !== null && p.first !== null, first: p.first ?? first, last: p.last ?? rest.join(" "), suffix: p.suffix ?? "", checked: false };
    });
  const [rows, setRows] = useState(start);
  const [result, setResult] = useState<W2SaveResult | null>(null);
  const [pending, go] = useTransition();
  const router = useRouter();
  const missing = rows.filter((r) => !r.onFile).length;
  const picked = rows.filter((r) => r.checked);
  const set = (id: string, patch: Partial<(typeof rows)[number]>) => {
    setResult(null);
    setRows((all) => all.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  function save() {
    go(async () => {
      const res = await saveW2NamesAction(picked.map(({ id, first, last, suffix }) => ({ id, first, last, suffix })));
      setResult(res);
      if (res.ok) {
        setRows((all) => all.map((r) => (r.checked ? { ...r, checked: false, onFile: true } : r)));
        router.refresh();
      }
    });
  }

  return (
    <Card>
      <CardHeader
        title="Names for W-2s and state reports"
        subtitle={missing === 0 ? "Everybody has a name on file." : `${missing} of ${rows.length} still need one. W-2s, the state wage file and new hire reports stop without it.`}
      />
      <p className="mt-2 text-sm text-[var(--admin-text-muted)]">
        Copy each name from the Social Security card. Add the middle initial if the card has one. Tick the row once you have looked at the card, then save.
      </p>
      <div className="mt-4 space-y-3">
        {rows.map((r) => (
          <div key={r.id} className="grid items-center gap-2 border-t border-[var(--admin-border)] pt-3 sm:grid-cols-[1.2fr_1.2fr_1.2fr_5rem_9rem]">
            <span className="text-sm text-[var(--admin-text)]">
              {r.shown}
              <span className={`block text-xs ${r.onFile ? "text-[var(--admin-green)]" : "text-[var(--admin-orange)]"}`}>{r.onFile ? "On file" : "Not on file"}</span>
            </span>
            <Input aria-label={`First name and middle initial for ${r.shown}`} placeholder="First name, initial" value={r.first} onChange={(e) => set(r.id, { first: e.target.value, checked: false })} />
            <Input aria-label={`Last name for ${r.shown}`} placeholder="Last name" value={r.last} onChange={(e) => set(r.id, { last: e.target.value, checked: false })} />
            <Input aria-label={`Suffix for ${r.shown}`} placeholder="Jr, Sr" value={r.suffix} onChange={(e) => set(r.id, { suffix: e.target.value, checked: false })} />
            <label className="flex items-center gap-2 text-xs text-[var(--admin-text)]">
              <input type="checkbox" checked={r.checked} onChange={(e) => set(r.id, { checked: e.target.checked })} />
              Matches the card
            </label>
          </div>
        ))}
      </div>
      <div className="mt-4">
        <Button type="button" onClick={save} disabled={pending || picked.length === 0}>
          {pending ? "Saving…" : `Save ${picked.length} checked`}
        </Button>
      </div>
      <Said result={result} />
    </Card>
  );
}

export function OwnerPremiumCard({ board, thisYear }: { board: W2Board; thisYear: number }) {
  const linked = board.people.filter((p) => p.shareholderId !== null);
  const [person, setPerson] = useState(linked[0]?.id ?? "");
  const [owner, setOwner] = useState(linked[0]?.shareholderId ?? "");
  const [year, setYear] = useState(thisYear);
  const [amount, setAmount] = useState("");
  const [source, setSource] = useState("");
  const [companyPaid, setCompanyPaid] = useState(false);
  const [linkSaid, setLinkSaid] = useState<W2SaveResult | null>(null);
  const [premSaid, setPremSaid] = useState<W2SaveResult | null>(null);
  const [pending, go] = useTransition();
  const router = useRouter();
  const chosen = board.people.find((p) => p.id === person);
  const isOwner = Boolean(chosen?.shareholderId);

  return (
    <Card>
      <CardHeader title="Owner on payroll, and his health premium" subtitle="Only for somebody who owns more than 2% of the company." />
      <p className="mt-2 text-sm text-[var(--admin-text-muted)]">
        When the company pays an owner&apos;s health insurance, the IRS counts it as pay: box 1 of the W-2, not boxes 3 and 5. The owner can then deduct it on his own return. If he pays it himself and is not paid back, leave this empty.
      </p>
      <div className="mt-4 grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
        <Field label="Person on payroll">
          <Select
            value={person}
            onChange={(e) => {
              setPerson(e.target.value);
              setOwner(board.people.find((p) => p.id === e.target.value)?.shareholderId ?? "");
              setLinkSaid(null);
              setPremSaid(null);
            }}
          >
            <option value="">Pick a person</option>
            {board.people.map((p) => (
              <option key={p.id} value={p.id}>{p.displayName}</option>
            ))}
          </Select>
        </Field>
        <Field label="Is this owner">
          <Select value={owner} onChange={(e) => setOwner(e.target.value)}>
            <option value="">Not an owner</option>
            {board.owners.map((o) => (
              <option key={o.id} value={o.id}>{`${o.name} (${o.ownershipMilliPct / 1000}%)`}</option>
            ))}
          </Select>
        </Field>
        <Button
          type="button"
          disabled={pending || person === "" || owner === (chosen?.shareholderId ?? "")}
          onClick={() =>
            go(async () => {
              const res = await saveOwnerLinkAction({ employeeId: person, shareholderId: owner });
              setLinkSaid(res);
              if (res.ok) router.refresh();
            })
          }
        >
          Save owner
        </Button>
      </div>
      <Said result={linkSaid} />

      {isOwner ? (
        <div className="mt-5 border-t border-[var(--admin-border)] pt-4">
          {board.premiums.filter((p) => p.employeeId === person).map((p) => (
            <p key={p.taxYear} className="text-sm text-[var(--admin-text)]">{`${p.taxYear}: ${money(p.cents)} on file. Source: ${p.source}`}</p>
          ))}
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <Field label="Year">
              <Select value={String(year)} onChange={(e) => setYear(Number(e.target.value))}>
                {[thisYear - 1, thisYear, thisYear + 1].map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </Select>
            </Field>
            <Field label="Total the company paid for the year">
              <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </Field>
            <Field label="Where the figure comes from">
              <Input value={source} maxLength={300} onChange={(e) => setSource(e.target.value)} />
            </Field>
          </div>
          <label className="mt-3 flex items-start gap-2 text-sm text-[var(--admin-text)]">
            <input type="checkbox" className="mt-1" checked={companyPaid} onChange={(e) => setCompanyPaid(e.target.checked)} />
            The company paid this, or paid him back, during that year.
          </label>
          <div className="mt-3">
            <Button
              type="button"
              disabled={pending}
              onClick={() =>
                go(async () => {
                  const res = await savePremiumAction({ employeeId: person, taxYear: year, amount, source, companyPaid });
                  setPremSaid(res);
                  if (res.ok) {
                    setAmount("");
                    setSource("");
                    setCompanyPaid(false);
                    router.refresh();
                  }
                })
              }
            >
              Save premium
            </Button>
          </div>
          <Said result={premSaid} />
        </div>
      ) : null}
    </Card>
  );
}
