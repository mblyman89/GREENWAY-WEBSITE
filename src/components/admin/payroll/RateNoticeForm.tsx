"use client";

/**
 * BA-13: type in one rate notice, with the paper beside you.
 *
 * Every check shown here is `checkNotice`, the same function the save runs, so
 * what the screen says will happen is what happens.
 */
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { saveRateNoticeAction } from "@/app/admin/books/payroll-rates/actions";
import { Button, Card, CardHeader, Field, Input, Select } from "@/components/admin/ui";
import { NOTICE_SPEC, checkNotice, showRate, whatItMeans, type NoticeAgency, type NoticeEntry, type RateNotice } from "@/lib/payroll/rate-notice-core";

type Split = { partA: number; partB: number };

export function RateNoticeForm({
  agency,
  years,
  defaultYear,
  onFile,
  priorSplits,
  disabledReason,
}: {
  agency: NoticeAgency;
  years: readonly number[];
  defaultYear: number;
  /** The newest revision for each year already typed in. */
  onFile: readonly RateNotice[];
  /** The rate in force the year before, keyed by the notice year. */
  priorSplits: Readonly<Record<number, Split | null>>;
  disabledReason: string | null;
}) {
  const spec = NOTICE_SPEC[agency];
  const blank: NoticeEntry = { agency, rateYear: defaultYear, total: "", partA: "", partB: "", noticeDate: "", correctionReason: "", confirmed: false };
  const [entry, setEntry] = useState<NoticeEntry>(blank);
  const [result, setResult] = useState<{ ok: boolean; lines: string[] } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  const previous = onFile.find((n) => n.rateYear === entry.rateYear) ?? null;
  const lastYear = priorSplits[entry.rateYear] ?? null;
  const started = [entry.total, entry.partA, entry.partB, entry.noticeDate].some((t) => t.trim() !== "");
  const check = checkNotice(entry, previous, lastYear);
  // Changing a figure clears the tick: he confirmed the old figure, not this one.
  const set = (patch: Partial<NoticeEntry>) => {
    setResult(null);
    setEntry((e) => ({ ...e, confirmed: false, ...patch }));
  };
  const id = (f: string) => `${agency}-${f}`;

  function save() {
    start(async () => {
      const r = await saveRateNoticeAction(entry);
      setResult(r.ok ? { ok: true, lines: [r.message] } : { ok: false, lines: r.errors });
      if (r.ok) {
        setEntry(blank);
        router.refresh();
      }
    });
  }

  return (
    <Card>
      <CardHeader title={spec.title} subtitle={spec.whereToFind} />
      {disabledReason ? (
        <p className="mt-3 text-sm text-[var(--admin-orange)]">{disabledReason}</p>
      ) : (
        <form
          className="mt-4 space-y-4"
          onSubmit={(ev) => {
            ev.preventDefault();
            save();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Step 1. Year the rate is for" htmlFor={id("year")} help="Printed at the top of the notice, not the year it was mailed.">
              <Select id={id("year")} value={entry.rateYear} onChange={(e) => set({ rateYear: Number(e.target.value) })}>
                {years.map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </Select>
            </Field>
            <Field label="Step 2. Date printed on the notice" htmlFor={id("date")} help="So this can be matched to the paper later.">
              <Input id={id("date")} type="date" value={entry.noticeDate} onChange={(e) => set({ noticeDate: e.target.value })} />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            {(["partA", "partB", "total"] as const).map((f, i) => (
              <Field
                key={f}
                label={`Step ${i + 3}. ${spec.labels[f]}`}
                htmlFor={id(f)}
                help={`${spec.help[f]} 2026 was ${agency === "esd" ? `${spec.example[f]}%` : `$${spec.example[f]}`}.`}
              >
                <Input id={id(f)} inputMode="decimal" autoComplete="off" value={entry[f]} onChange={(e) => set({ [f]: e.target.value })} />
              </Field>
            ))}
          </div>
          {previous ? (
            <Field
              label="Why are you correcting it?"
              htmlFor={id("why")}
              help={`Already on file for ${entry.rateYear}: ${showRate(agency, previous.totalRate)}. The old figure is kept, so past pay runs can still be explained. Pay runs already posted do not change.`}
            >
              <Input id={id("why")} value={entry.correctionReason} onChange={(e) => set({ correctionReason: e.target.value })} />
            </Field>
          ) : null}

          {started && check.warnings.length > 0 ? (
            <div className="rounded-[var(--admin-radius-sm)] border border-[var(--admin-orange)]/40 p-3 text-sm text-[var(--admin-text)]">
              {check.warnings.map((w) => (
                <p key={w}>{w}</p>
              ))}
              <label className="mt-2 flex items-center gap-2">
                <input type="checkbox" checked={entry.confirmed} onChange={(e) => set({ confirmed: e.target.checked })} />
                I checked this against the notice and it is right.
              </label>
            </div>
          ) : null}
          {started && !check.ok ? (
            <ul className="list-disc space-y-1 pl-5 text-sm text-[var(--admin-text-muted)]">
              {check.errors.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          ) : null}
          {check.ok ? (
            <p className="text-sm text-emerald-300">
              The parts add up: {showRate(agency, check.notice.totalRate)}. {whatItMeans(check.notice)}
            </p>
          ) : null}
          <Button type="submit" variant="save" disabled={!check.ok || pending}>
            {pending ? "Saving..." : previous ? "Save the correction" : "Save this notice"}
          </Button>
        </form>
      )}
      {result ? (
        <div role="status" className={`mt-3 text-sm ${result.ok ? "text-emerald-300" : "text-[var(--admin-danger)]"}`}>
          {result.lines.map((l) => (
            <p key={l}>{l}</p>
          ))}
        </div>
      ) : null}
    </Card>
  );
}
