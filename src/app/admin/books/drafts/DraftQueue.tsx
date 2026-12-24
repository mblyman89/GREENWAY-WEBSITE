/**
 * src/app/admin/books/drafts/DraftQueue.tsx   (P2 — bible 16 §16.7)
 *
 * The approval list, Sage Intacct style: one compact row per draft, a checkbox
 * per row, "Select all routine", and one Approve button for the lot. Click a
 * row to see its debit/credit lines. Flagged rows (outliers) are not ticked by
 * "Select all routine" — they need a deliberate look. "Select all shown" ticks
 * every postable row the filter shows (flags included) for a batch the owner
 * has already narrowed on purpose; each id still passes every guard.
 */
"use client";

import Link from "next/link";
import { Fragment, useMemo, useState, useTransition } from "react";

import type { QueueRow, OutlierFlag } from "@/lib/accounting/draft-queue-core";
import { BULK_CAP, OUTLIER_LABEL, kindLabel } from "@/lib/accounting/draft-queue-core";
import { DISCARD_REASON_MAX, DISCARD_REASON_MIN, planDiscard } from "@/lib/accounting/draft-discard-core";
import { bulkPostDraftsAction, discardDraftAction, postDraftAction } from "./actions";

export type QueueLine = {
  readonly accountCode: string;
  readonly accountName: string;
  readonly amountCents: number;
  readonly costClass: string | null;
  readonly description: string | null;
};

export type QueueItem = {
  readonly journalId: string;
  readonly journalDate: string;
  readonly sourceKind: string;
  readonly sourceRef: string | null;
  readonly memo: string;
  readonly entityLabel: string;
  readonly totalCents: number;
  readonly assumptionNote: string | null;
  readonly lines: readonly QueueLine[];
  readonly plan: { readonly ok: boolean; readonly action: string };
  readonly planText: string;
};

function money(cents: number): string {
  const neg = cents < 0;
  const abs = Math.abs(cents);
  const whole = Math.trunc(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${neg ? "-" : ""}$${whole}.${(abs % 100).toString().padStart(2, "0")}`;
}

const FLAG_TONE: Record<OutlierFlag, string> = {
  REFUSED: "bg-[var(--admin-orange)]/20 text-orange-100",
  UNBALANCED: "bg-[var(--admin-orange)]/20 text-orange-100",
  NEEDS_APPROVAL: "bg-[var(--admin-gold)]/20 text-yellow-100",
  UNCLASSIFIED: "bg-[var(--admin-gold)]/20 text-yellow-100",
  ASSUMPTION: "bg-white/10 text-white/70",
  LARGE_FOR_KIND: "bg-white/10 text-white/70",
};

type Banner = { ok: boolean; message: string; reasons?: { code: string; count: number; example: string }[]; next?: { label: string; href: string } } | null;

function NextLink({ next }: { next?: { label: string; href: string } }) {
  return next ? (
    <Link href={next.href} className="underline underline-offset-2 hover:text-white">
      Open {next.label}
    </Link>
  ) : null;
}

/** BA-15: the Discard box inside an opened draft. Reason first, then two presses. */
function DiscardBox({ item, pending, onDiscard }: { item: QueueItem; pending: boolean; onDiscard: (id: string, reason: string) => void }) {
  const [reason, setReason] = useState("");
  const [sure, setSure] = useState(false);
  const plan = planDiscard(item);
  if (!plan.ok) return <p className="mt-3 max-w-3xl text-xs text-white/45">{plan.why}</p>;
  const ready = reason.trim().length >= DISCARD_REASON_MIN;
  return (
    <details className="mt-3 max-w-3xl rounded-md border border-white/10 p-2 text-xs text-white/70">
      <summary className="cursor-pointer text-white/60 hover:text-white">This draft is wrong: discard it</summary>
      <p className="mt-2">
        Use this only when the entry itself is wrong. It leaves this list and never reaches the ledger; a full copy and your reason stay in the
        audit trail.{item.sourceKind === "intercompany" ? " Both halves of the transfer go together." : ""}
      </p>
      <p className="mt-1">
        <strong>To make it again:</strong> {plan.remake.how}{" "}
        <Link href={plan.remake.href} className="underline underline-offset-2 hover:text-white">
          {plan.remake.label}
        </Link>
      </p>
      <label className="mt-2 block">
        Why is it wrong? (required)
        <input
          value={reason}
          maxLength={DISCARD_REASON_MAX}
          onChange={(e) => {
            setReason(e.target.value);
            setSure(false);
          }}
          placeholder="For example: the drawer was counted as $0 by mistake"
          className="mt-1 block w-full rounded-md border border-white/15 bg-black/30 px-2 py-1.5 text-white"
        />
      </label>
      <button
        type="button"
        disabled={pending || !ready}
        onClick={() => (sure ? onDiscard(item.journalId, reason) : setSure(true))}
        className="mt-2 rounded-md border border-[var(--admin-orange)]/50 px-3 py-1.5 text-orange-100 hover:bg-[var(--admin-orange)]/10 disabled:opacity-40"
      >
        {pending ? "Working" : sure ? `Yes, discard ${money(item.totalCents)}` : "Discard draft"}
      </button>
    </details>
  );
}

export function DraftQueue({
  rows,
  routineIds,
  shownTotalCents,
}: {
  rows: readonly QueueRow<QueueItem>[];
  routineIds: readonly string[];
  shownTotalCents: number;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<string | null>(null);
  const [banner, setBanner] = useState<Banner>(null);
  const [done, setDone] = useState<Set<string>>(new Set());
  const [pending, start] = useTransition();

  const live = useMemo(() => rows.filter((r) => !done.has(r.draft.journalId)), [rows, done]);
  const selTotal = live.filter((r) => selected.has(r.draft.journalId)).reduce((s, r) => s + Math.abs(r.draft.totalCents), 0);
  const liveRoutine = routineIds.filter((id) => !done.has(id));
  // Everything the current filter shows that can post (flags included), capped
  // like the server. For a batch the owner has already narrowed on purpose,
  // e.g. the "Intercompany" chip. Each id still passes every guard one by one.
  const liveShown = live.filter((r) => r.postable).slice(0, BULK_CAP).map((r) => r.draft.journalId);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function approve(ids: string[]) {
    if (ids.length === 0) return;
    setBanner(null);
    start(async () => {
      if (ids.length === 1) {
        const r = await postDraftAction(ids[0]);
        if (r.ok) setDone((p) => new Set(p).add(ids[0]));
        setBanner({ ok: r.ok, message: r.message });
      } else {
        const r = await bulkPostDraftsAction(ids);
        setBanner({ ok: r.refused === 0, message: r.message, reasons: r.reasons });
        // The page revalidates; until it re-renders, hide everything we sent so
        // the owner is not tempted to click twice. Refused ones come back on reload.
        setDone((p) => new Set([...p, ...ids]));
      }
      setSelected(new Set());
    });
  }

  // BA-15: one draft at a time, on purpose. A wrong draft deserves a look and a
  // written reason; there is no "discard all".
  function discard(id: string, reason: string) {
    setBanner(null);
    start(async () => {
      const r = await discardDraftAction(id, reason);
      if (r.ok) {
        setDone((p) => new Set([...p, ...r.journalIds]));
        setSelected((p) => new Set([...p].filter((x) => !r.journalIds.includes(x))));
        setOpen(null);
      }
      setBanner({ ok: r.ok, message: r.message, next: r.remake ? { label: r.remake.label, href: r.remake.href } : undefined });
    });
  }

  if (live.length === 0) {
    return (
      <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6 text-sm text-white/60">
        {banner ? (
          <p className="mb-2 text-emerald-200/90">
            {banner.message} <NextLink next={banner.next} />
          </p>
        ) : null}
        Nothing matches. Every entry here has reached the ledger, or the filter hides it.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Action bar — sticky, so the button is always under the thumb. */}
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-[#101410]/95 p-3 backdrop-blur">
        <button
          type="button"
          onClick={() => setSelected(new Set(liveRoutine))}
          className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-white/80 hover:bg-white/5"
        >
          Select all routine ({liveRoutine.length})
        </button>
        {liveShown.length > liveRoutine.length && (
          <button
            type="button"
            onClick={() => setSelected(new Set(liveShown))}
            title="Ticks every row on screen that can post, flagged ones included. Read the flags first."
            className="rounded-lg border border-[var(--admin-gold)]/40 px-3 py-1.5 text-xs text-white/80 hover:bg-white/5"
          >
            Select all shown ({liveShown.length})
          </button>
        )}
        <button
          type="button"
          onClick={() => setSelected(new Set())}
          className="rounded-lg px-2 py-1.5 text-xs text-white/50 hover:text-white"
        >
          Clear
        </button>
        <span className="text-xs text-white/55">
          {selected.size} selected · {money(selTotal)}
        </span>
        <button
          type="button"
          disabled={pending || selected.size === 0}
          onClick={() => approve([...selected])}
          className="ml-auto rounded-lg bg-[var(--admin-gold)] px-4 py-2 text-xs font-semibold text-black disabled:opacity-40"
        >
          {pending ? "Posting…" : `Approve & post ${selected.size || ""}`.trim()}
        </button>
      </div>

      {banner && (
        <div
          role="status"
          className={
            "rounded-xl p-3 text-sm " +
            (banner.ok
              ? "border border-emerald-400/40 bg-emerald-400/[0.07] text-emerald-100/90"
              : "border border-[var(--admin-orange)]/45 bg-[var(--admin-orange)]/[0.08] text-white/85")
          }
        >
          {banner.message} <NextLink next={banner.next} />
          {banner.reasons && banner.reasons.length > 0 && (
            <ul className="mt-2 space-y-1 text-xs text-white/70">
              {banner.reasons.map((r) => (
                <li key={r.code}>
                  <strong>{r.count}×</strong> {r.example}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-white/10">
        <table className="w-full text-sm">
          <thead className="bg-white/[0.04] text-left text-[11px] uppercase tracking-wide text-white/45">
            <tr>
              <th className="w-10 px-3 py-2" aria-label="Select" />
              <th className="px-2 py-2 font-medium">Date</th>
              <th className="px-2 py-2 font-medium">Type</th>
              <th className="px-2 py-2 font-medium">Description</th>
              <th className="px-2 py-2 font-medium">Check</th>
              <th className="px-3 py-2 text-right font-medium">Amount</th>
              <th className="w-24 px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {live.map((r) => {
              const d = r.draft;
              const isOpen = open === d.journalId;
              return (
                <Fragment key={d.journalId}>
                  <tr className={"border-t border-white/5 " + (selected.has(d.journalId) ? "bg-[var(--admin-gold)]/[0.06]" : "hover:bg-white/[0.02]")}>
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        aria-label={`Select ${d.memo}`}
                        disabled={!r.postable}
                        checked={selected.has(d.journalId)}
                        onChange={() => toggle(d.journalId)}
                        className="h-4 w-4 accent-[var(--admin-gold)]"
                      />
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 tabular-nums text-white/70">{d.journalDate}</td>
                    <td className="whitespace-nowrap px-2 py-2 text-xs text-white/55">{kindLabel(d.sourceKind)}</td>
                    <td className="px-2 py-2">
                      <button type="button" onClick={() => setOpen(isOpen ? null : d.journalId)} className="text-left text-white/85 hover:text-white">
                        <span aria-hidden className="mr-1 text-white/35">{isOpen ? "▾" : "▸"}</span>
                        {d.memo}
                      </button>
                    </td>
                    <td className="px-2 py-2">
                      {r.flags.length === 0 ? (
                        <span className="text-xs text-emerald-300/80">✓ Routine</span>
                      ) : (
                        <span className="flex flex-wrap gap-1">
                          {r.flags.map((f) => (
                            <span key={f} className={"rounded-full px-2 py-0.5 text-[10px] " + FLAG_TONE[f]}>
                              {OUTLIER_LABEL[f]}
                            </span>
                          ))}
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-white/85">{money(d.totalCents)}</td>
                    <td className="px-3 py-2 text-right">
                      {r.postable && (
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => approve([d.journalId])}
                          className="rounded-md border border-white/15 px-2 py-1 text-[11px] text-white/75 hover:bg-white/5 disabled:opacity-40"
                        >
                          {d.plan.action === "approve_then_post" ? "Approve" : "Post"}
                        </button>
                      )}
                    </td>
                  </tr>
                  {isOpen && (
                    <tr className="bg-black/20">
                      <td />
                      <td colSpan={6} className="px-2 pb-4 pt-1">
                        <p className="mb-2 text-xs text-white/45">
                          {d.entityLabel}
                          {d.sourceRef ? ` · ref ${d.sourceRef}` : ""} · {d.planText}
                        </p>
                        {d.assumptionNote && (
                          <p className="mb-2 rounded-md border border-[var(--admin-gold)]/35 bg-[var(--admin-gold)]/[0.06] p-2 text-xs text-white/75">
                            <strong>Assumption:</strong> {d.assumptionNote}
                          </p>
                        )}
                        <table className="w-full max-w-3xl text-xs">
                          <thead className="text-white/40">
                            <tr>
                              <th className="pb-1 text-left font-normal">Account</th>
                              <th className="pb-1 text-left font-normal">280E</th>
                              <th className="pb-1 text-right font-normal">Debit</th>
                              <th className="pb-1 text-right font-normal">Credit</th>
                            </tr>
                          </thead>
                          <tbody className="text-white/75">
                            {d.lines.map((l, i) => (
                              <tr key={i} className="border-t border-white/5">
                                <td className="py-1 pr-2">
                                  <span className="tabular-nums text-white/45">{l.accountCode}</span> {l.accountName}
                                  {l.description ? <span className="block text-white/35">{l.description}</span> : null}
                                </td>
                                <td className="py-1 pr-2 text-white/45">{l.costClass && l.costClass !== "none" ? l.costClass : "—"}</td>
                                <td className="py-1 text-right tabular-nums">{l.amountCents > 0 ? money(l.amountCents) : ""}</td>
                                <td className="py-1 text-right tabular-nums">{l.amountCents < 0 ? money(-l.amountCents) : ""}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        <Link href={`/admin/books/attachments?entry=${d.journalId}`} className="mt-3 inline-block text-xs text-white/70 underline underline-offset-2 hover:text-white">
                          Receipts and bills
                        </Link>
                        <DiscardBox item={d} pending={pending} onDiscard={discard} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t border-white/10 bg-white/[0.03] text-xs text-white/55">
              <td colSpan={5} className="px-3 py-2">
                {live.length} shown
              </td>
              <td className="px-3 py-2 text-right tabular-nums text-white/80">{money(shownTotalCents)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
