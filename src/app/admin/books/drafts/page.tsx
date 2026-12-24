/**
 * src/app/admin/books/drafts/page.tsx   (slice books-85, closes D-67)
 *
 * WAITING TO BE POSTED. The screen D-67 said did not exist.
 *
 * Michael asked, in books-84: "Do we have a screen built for me to review
 * journal entries waiting to be posted to the ledger?" The honest answer then
 * was no — six slices of builders had been quietly filling a queue with no
 * outlet, and every entry the system had ever written was stranded as a draft.
 * This is the outlet.
 *
 * The gate is `requireBooksAccess()` — is_owner() in application form. It is
 * deliberately not the only protection: the read goes through the session
 * client, so RLS on gl_journals (migration 0185) refuses anyone else even if
 * this page were mis-gated, and gl_post_journal re-checks every posting rule
 * from scratch.
 */

import Link from "next/link";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { listDraftJournals } from "@/lib/accounting/approval-service";
import { DraftQueue, type QueueItem } from "./DraftQueue";
import { buildQueueView, parseQueueFilter, kindLabel, BULK_CAP } from "@/lib/accounting/draft-queue-core";
// books-91: the worked example. Rendered ABOVE the list and collapsed, so the
// question "what am I actually looking at?" has an answer on this page even on
// a day when the list is empty. Pure: it needs no database and no session.
import { JournalSpecimen } from "./JournalSpecimen";
// Fix Phase 2.8 (G-48): the refund door. Defaults to yesterday (Pacific),
// because today is refused until the day is over.
import { DraftRefundsPanel } from "./DraftRefundsPanel";
import { addPacificDays, pacificToday } from "@/lib/reports/timezone";
// books-overhaul: tabs — the queue is the page; refunds and the explanation
// each get their own tab so the list is the first thing you see.
import { PageTabs } from "@/components/admin/ui/PageTabs";
import { HelpProse } from "@/components/admin/books/HelpProse";
import { resolveTab, type TabSpec } from "@/lib/admin/page-tabs-core";

export const dynamic = "force-dynamic";

export default async function DraftsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireBooksAccess();
  const sp = await searchParams;
  const filter = parseQueueFilter(sp);
  const entity = sp.entity && sp.entity.trim() !== "" ? sp.entity.trim() : null;

  if (!isSupabaseServiceConfigured) {
    return (
      <div className="space-y-6">
        <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6 text-sm text-white/50">
          Supabase isn&apos;t configured in this environment, so the books are unavailable.
        </div>
        {/*
          The worked example needs no database: it is built by the same pure
          engine the real path uses. So it stays readable even here, which is
          the one screen state where a person most needs to know what they were
          supposed to be looking at.
        */}
        <JournalSpecimen />
      </div>
    );
  }

  const result = await listDraftJournals(entity, 500);
  const tabs: TabSpec[] = [
    { key: "queue", label: "Waiting", count: result.ok ? result.drafts.length : null, attention: result.ok && result.drafts.length > 0 },
    { key: "refunds", label: "Draft refunds" },
    { key: "help", label: "Help" },
  ];
  const tab = resolveTab(tabs, { tab: sp.tab }, tabs[0].key);

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-xl font-semibold text-white">Waiting to be posted</h1>
          <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] uppercase tracking-wide text-white/50">owner only</span>
        </div>
        <nav className="flex flex-wrap gap-3 text-xs">
          <Link href="/admin/books/ledger" className="text-white/50 hover:text-white">General ledger →</Link>
          <Link href="/admin/books/journal" className="text-white/50 hover:text-white">Write an entry →</Link>
          <Link href="/admin/books/trial-balance" className="text-white/50 hover:text-white">Trial balance →</Link>
        </nav>
      </header>

      <PageTabs base="/admin/books/drafts" tabs={tabs} active={tab} keep={sp} allow={["entity", "kind", "from", "to", "min", "max", "show"]} ariaLabel="Page sections" />

      {tab === "queue" ? (
        !result.ok ? (
          <div className="rounded-xl border border-[var(--admin-orange)]/45 bg-[var(--admin-orange)]/[0.08] p-4 text-sm text-white/80">
            {result.message}
          </div>
        ) : (
          <QueueSection drafts={result.drafts} filter={filter} entity={entity} />
        )
      ) : null}

      {tab === "refunds" ? <DraftRefundsPanel defaultDay={addPacificDays(pacificToday(), -1)} /> : null}

      {tab === "help" ? (
        <HelpProse>
          <p>
            Everything the system has written and nobody has posted yet. Sales, purchases, bank activity and
            corrections all land here first. Nothing on this page has touched your ledger, your trial balance or
            your tax figures — a draft is a proposal, not a fact.
          </p>
          <p>
            Posting is one way. Once an entry is posted it gets a permanent number and becomes history that is never
            edited; if it turns out to be wrong, the fix is a reversal, which comes back to this page as a new draft
            for you to look at.
          </p>
          <p>
            &ldquo;Routine&rdquo; means balanced, under your approval limit, with nothing unusual. Each click approves
            up to {BULK_CAP}; every entry still passes every check one at a time.
          </p>
          <p>
            A draft that is wrong can be thrown away before it is posted: open it, press &ldquo;This draft is wrong&rdquo;,
            write why, and discard it. The box tells you which screen makes it again. A few entries are written only
            once (opening balances, delivery receipts, inventory audits, excise payments); those cannot be discarded.
          </p>
          <JournalSpecimen />
        </HelpProse>
      ) : null}
    </div>
  );
}

type Drafts = Awaited<ReturnType<typeof listDraftJournals>>["drafts"];

function toItem(d: Drafts[number]): QueueItem {
  return {
    journalId: d.journalId,
    journalDate: d.journalDate,
    sourceKind: d.sourceKind,
    sourceRef: d.sourceRef,
    memo: d.memo,
    entityLabel: d.entityName || d.entityCode,
    totalCents: d.totalCents,
    assumptionNote: d.assumptionNote,
    lines: d.lines,
    plan: { ok: d.plan.ok, action: d.plan.action },
    planText: d.plan.ok ? d.plan.reason : d.plan.message,
  };
}

function QueueSection({
  drafts,
  filter,
  entity,
}: {
  drafts: Drafts;
  filter: ReturnType<typeof parseQueueFilter>;
  entity: string | null;
}) {
  const view = buildQueueView(drafts.map(toItem), filter);
  const href = (patch: Record<string, string | null>) => {
    const q = new URLSearchParams();
    const base: Record<string, string | null> = {
      entity,
      kind: filter.kind,
      from: filter.from,
      to: filter.to,
      min: filter.minCents !== null ? String(filter.minCents / 100) : null,
      max: filter.maxCents !== null ? String(filter.maxCents / 100) : null,
      show: filter.show === "all" ? null : filter.show,
      ...patch,
    };
    for (const [k, v] of Object.entries(base)) if (v) q.set(k, v);
    const s = q.toString();
    return s ? `/admin/books/drafts?${s}` : "/admin/books/drafts";
  };
  const chip = (active: boolean) =>
    "rounded-full border px-3 py-1 text-xs " +
    (active ? "border-[var(--admin-gold)] bg-[var(--admin-gold)]/15 text-white" : "border-white/15 text-white/60 hover:text-white");
  const total = drafts.length;

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={href({ kind: null })} className={chip(!filter.kind)}>
          All types ({total})
        </Link>
        {view.kinds.map((k) => (
          <Link key={k.kind} href={href({ kind: k.kind })} className={chip(filter.kind === k.kind)}>
            {kindLabel(k.kind)} ({k.count})
          </Link>
        ))}
        <span className="mx-1 h-4 w-px bg-white/15" />
        {(["all", "routine", "flagged"] as const).map((s) => (
          <Link key={s} href={href({ show: s === "all" ? null : s })} className={chip(filter.show === s)}>
            {s === "all" ? "Everything" : s === "routine" ? "Routine only" : "Needs a look"}
          </Link>
        ))}
      </div>

      <form method="get" className="flex flex-wrap items-end gap-3 text-xs text-white/55">
        {entity && <input type="hidden" name="entity" value={entity} />}
        {filter.kind && <input type="hidden" name="kind" value={filter.kind} />}
        {filter.show !== "all" && <input type="hidden" name="show" value={filter.show} />}
        <label className="flex flex-col gap-1">
          From
          <input type="date" name="from" defaultValue={filter.from ?? ""} className="rounded-md border border-white/15 bg-black/30 px-2 py-1 text-white" />
        </label>
        <label className="flex flex-col gap-1">
          To
          <input type="date" name="to" defaultValue={filter.to ?? ""} className="rounded-md border border-white/15 bg-black/30 px-2 py-1 text-white" />
        </label>
        <label className="flex flex-col gap-1">
          Min $
          <input name="min" inputMode="decimal" defaultValue={filter.minCents !== null ? filter.minCents / 100 : ""} className="w-24 rounded-md border border-white/15 bg-black/30 px-2 py-1 text-white" />
        </label>
        <label className="flex flex-col gap-1">
          Max $
          <input name="max" inputMode="decimal" defaultValue={filter.maxCents !== null ? filter.maxCents / 100 : ""} className="w-24 rounded-md border border-white/15 bg-black/30 px-2 py-1 text-white" />
        </label>
        <button type="submit" className="rounded-md border border-white/20 px-3 py-1.5 text-white/80 hover:bg-white/5">
          Apply
        </button>
        <Link href="/admin/books/drafts" className="py-1.5 text-white/45 hover:text-white">
          Reset
        </Link>
      </form>

      {total >= 500 && (
        <p className="text-xs text-[var(--admin-gold)]">
          Showing the newest 500 drafts. Approve these and the older ones will appear.
        </p>
      )}

      <DraftQueue rows={view.rows} routineIds={view.routineIds} shownTotalCents={view.shownTotalCents} />
    </section>
  );
}
