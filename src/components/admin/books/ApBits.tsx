/**
 * Small shared pieces for the "What you owe" reports (PR-6). Markup only.
 */
import Link from "next/link";

import { formatCents } from "@/lib/accounting/financial-statements-core";
import { AGING_BUCKETS, type AgingBucket } from "@/lib/accounting/reports/ap-core";

export const BUCKET_TONE: Record<AgingBucket, { bar: string; text: string }> = {
  current: { bar: "bg-emerald-400/70", text: "text-emerald-300" },
  d31_60: { bar: "bg-[var(--admin-gold)]/80", text: "text-[var(--admin-gold)]" },
  d61_90: { bar: "bg-orange-400/80", text: "text-orange-300" },
  over_90: { bar: "bg-red-400/80", text: "text-red-300" },
};

export function Money({ cents, muted, strong }: { cents: number; muted?: boolean; strong?: boolean }) {
  if (cents === 0 && muted) return <span className="text-white/25">—</span>;
  return <span className={`tabular-nums ${cents < 0 ? "text-orange-300" : strong ? "text-white" : "text-white/85"} print:text-black`}>{formatCents(cents)}</span>;
}

/** The four aging totals as cards with a stacked bar — the answer before the table. */
export function AgingCards({ totals, total }: { totals: Record<AgingBucket, number>; total: number }) {
  const pct = (c: number) => (total > 0 ? Math.max(0, Math.round((c * 1000) / total) / 10) : 0);
  return (
    <div className="mb-6 space-y-3">
      <div className="grid gap-3 sm:grid-cols-5">
        <div className="rounded-xl border border-[var(--admin-gold)]/50 bg-[var(--admin-gold)]/[0.08] p-4 sm:col-span-1 print:border-black/30">
          <p className="text-xs uppercase tracking-wide text-[var(--admin-gold)] print:text-black">You owe</p>
          <p className="mt-1 text-xl font-bold tabular-nums">{formatCents(total)}</p>
        </div>
        {AGING_BUCKETS.map((b) => (
          <div key={b.key} className="rounded-xl border border-white/10 bg-white/[0.03] p-4 print:border-black/20">
            <p className="flex items-center gap-2 text-xs uppercase tracking-wide text-white/50">
              <span className={`inline-block h-2 w-2 rounded-full ${BUCKET_TONE[b.key].bar}`} />
              {b.label}
            </p>
            <p className={`mt-1 text-xl font-bold tabular-nums ${totals[b.key] !== 0 && b.key !== "current" ? BUCKET_TONE[b.key].text : ""}`}>{formatCents(totals[b.key])}</p>
            <p className="text-xs text-white/40">{pct(totals[b.key])}% of the total</p>
          </div>
        ))}
      </div>
      {total > 0 ? (
        <div className="flex h-2.5 overflow-hidden rounded-full bg-white/5 print:hidden" aria-hidden>
          {AGING_BUCKETS.map((b) => (totals[b.key] > 0 ? <div key={b.key} className={BUCKET_TONE[b.key].bar} style={{ width: `${pct(totals[b.key])}%` }} /> : null))}
        </div>
      ) : null}
    </div>
  );
}

/** The tie-out line every AP report ends with. */
export function ApTieOut({ ties, openCents, ledgerCents, asOf }: { ties: boolean; openCents: number; ledgerCents: number; asOf: string }) {
  return (
    <div className={`mt-6 rounded-xl border p-3 text-xs ${ties ? "border-emerald-400/40 bg-emerald-400/[0.06]" : "border-orange-400/50 bg-orange-400/[0.08]"} print:border-black/30`}>
      <span className="font-semibold">{ties ? "✓ Ties to the books." : "✗ Does not tie to the books."}</span>{" "}
      <span className="text-white/70 print:text-black/70">
        Accounts Payable (30000) on the books: <strong className="text-white print:text-black">{formatCents(ledgerCents)}</strong> · this report:{" "}
        <strong className="text-white print:text-black">{formatCents(openCents)}</strong>.{" "}
        <Link href={`/admin/books/ledger?${new URLSearchParams({ entity: "greenway", account: "30000", to: asOf }).toString()}`} className="underline hover:text-white print:hidden">
          See every entry
        </Link>
      </span>
    </div>
  );
}

/** Links between the three "What you owe" reports, so the owner never hunts. */
export function OweTabs({ active, asOf }: { active: "aging" | "unpaid" | "balance"; asOf: string }) {
  const q = new URLSearchParams({ period: "custom", to: asOf }).toString();
  const tabs = [
    { id: "aging", label: "Aging summary", href: `/admin/books/reports/ap-aging?${q}` },
    { id: "unpaid", label: "Unpaid bills", href: `/admin/books/reports/unpaid-bills?${q}` },
    { id: "balance", label: "Vendor balance", href: `/admin/books/reports/vendor-balance` },
  ];
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="mr-1 text-xs font-medium uppercase tracking-wide text-white/45">What you owe</span>
      {tabs.map((t) => (
        <Link
          key={t.id}
          href={t.href}
          className={"rounded-full border px-3 py-1 text-xs " + (active === t.id ? "border-[var(--admin-gold)] bg-[var(--admin-gold)]/15 text-white" : "border-white/15 text-white/60 hover:text-white")}
        >
          {t.label}
        </Link>
      ))}
    </div>
  );
}
