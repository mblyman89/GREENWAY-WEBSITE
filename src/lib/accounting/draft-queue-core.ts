/**
 * src/lib/accounting/draft-queue-core.ts   (P2 — bible part 16 §16.7)
 *
 * FAST DRAFT APPROVAL, the Sage Intacct way: filter the queue, tick a box per
 * row (or "select all routine"), approve the lot. Pure — no database, no React.
 *
 * Every selected id still goes through approveAndPostJournal one at a time, so
 * no database guard is skipped (period open, balanced, policy, self-approval).
 * This file only decides WHICH rows are safe to offer for one-click bulk
 * approval and which need a deliberate single look (an "outlier").
 */

/** The minimum a draft must carry for the queue logic. DraftJournal satisfies it. */
export type QueueDraft = {
  readonly journalId: string;
  readonly journalDate: string;
  readonly sourceKind: string;
  readonly memo: string;
  readonly totalCents: number;
  readonly assumptionNote: string | null;
  readonly lines: readonly { readonly accountCode: string; readonly amountCents: number }[];
  readonly plan: { readonly ok: boolean; readonly action: string };
};

export type OutlierFlag =
  | "REFUSED" // planApproval refused: cannot post as it stands
  | "UNBALANCED" // debits ≠ credits: the database would refuse it
  | "NEEDS_APPROVAL" // over the approval-policy threshold
  | "UNCLASSIFIED" // touches 20890 Inventory — UNCLASSIFIED (quarantine)
  | "ASSUMPTION" // the builder recorded an assumption a human should read
  | "LARGE_FOR_KIND"; // more than LARGE_FACTOR × the median of its source kind

export const OUTLIER_LABEL: Record<OutlierFlag, string> = {
  REFUSED: "Can't post yet",
  UNBALANCED: "Debits ≠ credits",
  NEEDS_APPROVAL: "Over approval limit",
  UNCLASSIFIED: "Unclassified inventory",
  ASSUMPTION: "Has an assumption",
  LARGE_FOR_KIND: "Unusually large",
};

/** Accounts whose presence always earns a second look. */
export const WATCH_ACCOUNTS: readonly string[] = ["20890"];
/** "Unusually large" = more than this many times the median of the same kind. */
export const LARGE_FACTOR = 3;
/** The median is only meaningful with at least this many drafts of a kind. */
export const LARGE_MIN_SAMPLE = 5;
/** Server-side cap per click, same as the list's default page size. */
export const BULK_CAP = 200;

export type QueueFilter = {
  readonly kind: string | null;
  readonly from: string | null; // YYYY-MM-DD inclusive
  readonly to: string | null;
  readonly minCents: number | null;
  readonly maxCents: number | null;
  readonly show: "all" | "routine" | "flagged";
};

export const EMPTY_FILTER: QueueFilter = {
  kind: null,
  from: null,
  to: null,
  minCents: null,
  maxCents: null,
  show: "all",
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function dollarsParam(v: string | undefined): number | null {
  if (v === undefined || v.trim() === "") return null;
  const n = Number(v.replace(/[$,\s]/g, ""));
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

/** URL search params → a filter. Anything malformed is ignored, never thrown. */
export function parseQueueFilter(sp: Record<string, string | undefined>): QueueFilter {
  const kind = sp.kind && /^[a-z0-9_]{1,40}$/.test(sp.kind) ? sp.kind : null;
  const from = sp.from && DATE.test(sp.from) ? sp.from : null;
  const to = sp.to && DATE.test(sp.to) ? sp.to : null;
  const show = sp.show === "routine" || sp.show === "flagged" ? sp.show : "all";
  return { kind, from, to, minCents: dollarsParam(sp.min), maxCents: dollarsParam(sp.max), show };
}

export function isBalanced(d: QueueDraft): boolean {
  return d.lines.reduce((s, l) => s + l.amountCents, 0) === 0;
}

function median(xs: readonly number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}

/** Median total per source kind, only for kinds with enough drafts to judge. */
export function mediansByKind(drafts: readonly QueueDraft[]): Map<string, number> {
  const by = new Map<string, number[]>();
  for (const d of drafts) {
    const arr = by.get(d.sourceKind) ?? [];
    arr.push(Math.abs(d.totalCents));
    by.set(d.sourceKind, arr);
  }
  const out = new Map<string, number>();
  for (const [k, xs] of by) if (xs.length >= LARGE_MIN_SAMPLE) out.set(k, median(xs));
  return out;
}

export function flagsFor(d: QueueDraft, medians: Map<string, number>): OutlierFlag[] {
  const f: OutlierFlag[] = [];
  if (!d.plan.ok) f.push("REFUSED");
  if (!isBalanced(d)) f.push("UNBALANCED");
  if (d.plan.ok && d.plan.action === "approve_then_post") f.push("NEEDS_APPROVAL");
  if (d.lines.some((l) => WATCH_ACCOUNTS.includes(l.accountCode))) f.push("UNCLASSIFIED");
  if (d.assumptionNote && d.assumptionNote.trim() !== "") f.push("ASSUMPTION");
  const med = medians.get(d.sourceKind);
  if (med !== undefined && med > 0 && Math.abs(d.totalCents) > LARGE_FACTOR * med) f.push("LARGE_FOR_KIND");
  return f;
}

export type QueueRow<T extends QueueDraft> = {
  readonly draft: T;
  readonly flags: readonly OutlierFlag[];
  /** Safe to include in "Approve all routine": postable, balanced, no flags. */
  readonly routine: boolean;
  /** Can be posted at all (single click), flags or not. */
  readonly postable: boolean;
};

export type KindSummary = {
  readonly kind: string;
  readonly count: number;
  readonly totalCents: number;
  readonly routine: number;
};

export type QueueView<T extends QueueDraft> = {
  readonly rows: readonly QueueRow<T>[];
  readonly kinds: readonly KindSummary[]; // over the WHOLE queue, for the filter chips
  readonly shownTotalCents: number;
  readonly routineIds: readonly string[]; // within the filtered rows, capped at BULK_CAP
  readonly flaggedCount: number;
};

export function buildQueueView<T extends QueueDraft>(drafts: readonly T[], filter: QueueFilter): QueueView<T> {
  const medians = mediansByKind(drafts);
  const all = drafts.map((draft): QueueRow<T> => {
    const flags = flagsFor(draft, medians);
    const postable = draft.plan.ok && isBalanced(draft);
    return { draft, flags, postable, routine: postable && flags.length === 0 };
  });

  const kindMap = new Map<string, { count: number; totalCents: number; routine: number }>();
  for (const r of all) {
    const k = kindMap.get(r.draft.sourceKind) ?? { count: 0, totalCents: 0, routine: 0 };
    k.count += 1;
    k.totalCents += Math.abs(r.draft.totalCents);
    if (r.routine) k.routine += 1;
    kindMap.set(r.draft.sourceKind, k);
  }
  const kinds = [...kindMap.entries()]
    .map(([kind, v]) => ({ kind, ...v }))
    .sort((a, b) => b.count - a.count || a.kind.localeCompare(b.kind));

  const rows = all.filter((r) => {
    const d = r.draft;
    if (filter.kind && d.sourceKind !== filter.kind) return false;
    if (filter.from && d.journalDate < filter.from) return false;
    if (filter.to && d.journalDate > filter.to) return false;
    const amt = Math.abs(d.totalCents);
    if (filter.minCents !== null && amt < filter.minCents) return false;
    if (filter.maxCents !== null && amt > filter.maxCents) return false;
    if (filter.show === "routine" && !r.routine) return false;
    if (filter.show === "flagged" && r.flags.length === 0) return false;
    return true;
  });

  return {
    rows,
    kinds,
    shownTotalCents: rows.reduce((s, r) => s + Math.abs(r.draft.totalCents), 0),
    routineIds: rows.filter((r) => r.routine).slice(0, BULK_CAP).map((r) => r.draft.journalId),
    flaggedCount: rows.filter((r) => r.flags.length > 0).length,
  };
}

/** Plain-English label for a source kind ("pos_sale" → "Register sales"). */
export function kindLabel(kind: string): string {
  const known: Record<string, string> = {
    // The 16 values of gl_journals.source_kind (0172:277-280 check constraint).
    manual: "Manual entries",
    opening_balance: "Opening balances",
    pos_sale: "Register sales",
    purchase: "Purchases & bills",
    payroll: "Payroll",
    excise: "Excise tax",
    inventory: "Inventory adjustments",
    bank: "Bank, drawer & cash",
    loan: "Loans",
    crypto: "Crypto",
    atm: "ATM",
    intercompany: "Intercompany",
    depreciation: "Depreciation",
    accrual: "Accruals",
    close: "Period close",
    reversal: "Reversals",
  };
  return known[kind] ?? kind.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

export type BulkItem = { readonly journalId: string; readonly ok: boolean; readonly code: string; readonly message: string };

/** Clean the posted id list: strings only, de-duplicated, capped. */
export function sanitizeBulkIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  for (const v of raw) {
    if (typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v)) seen.add(v);
    if (seen.size >= BULK_CAP) break;
  }
  return [...seen];
}

/** One sentence for the banner, plus the refusals grouped by reason. */
export function summarizeBulk(items: readonly BulkItem[]): {
  posted: number;
  refused: number;
  message: string;
  reasons: { code: string; count: number; example: string }[];
} {
  const posted = items.filter((i) => i.ok).length;
  const refused = items.length - posted;
  const by = new Map<string, { count: number; example: string }>();
  for (const i of items) {
    if (i.ok) continue;
    const r = by.get(i.code) ?? { count: 0, example: i.message };
    r.count += 1;
    by.set(i.code, r);
  }
  const reasons = [...by.entries()].map(([code, v]) => ({ code, ...v })).sort((a, b) => b.count - a.count);
  const message =
    items.length === 0
      ? "Nothing was selected, so nothing was posted."
      : refused === 0
        ? `Posted ${posted} ${posted === 1 ? "entry" : "entries"} to the ledger.`
        : `Posted ${posted}, refused ${refused}. The refused ones are still waiting, untouched.`;
  return { posted, refused, message, reasons };
}
