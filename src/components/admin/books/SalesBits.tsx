/**
 * Small shared pieces for the sales / tax / receivables reports (PR-7). Markup only.
 */
import Link from "next/link";

import { formatCents } from "@/lib/accounting/financial-statements-core";

export function StatCard({ label, cents, value, hint, gold }: { label: string; cents?: number; value?: React.ReactNode; hint?: string; gold?: boolean }) {
  return (
    <div className={`rounded-xl border p-4 ${gold ? "border-[var(--admin-gold)]/50 bg-[var(--admin-gold)]/[0.08]" : "border-white/10 bg-white/[0.03]"} print:border-black/20`}>
      <p className={`text-xs uppercase tracking-wide ${gold ? "text-[var(--admin-gold)]" : "text-white/50"} print:text-black`}>{label}</p>
      <p className="mt-1 text-xl font-bold tabular-nums text-white print:text-black">{value ?? formatCents(cents ?? 0)}</p>
      {hint ? <p className="mt-0.5 text-[11px] text-white/45 print:text-black/60">{hint}</p> : null}
    </div>
  );
}

export function Cents({ cents, muted, strong, negative }: { cents: number; muted?: boolean; strong?: boolean; negative?: boolean }) {
  if (cents === 0 && muted) return <span className="text-white/25">—</span>;
  const shown = negative ? -Math.abs(cents) : cents;
  return (
    <span className={`tabular-nums ${shown < 0 ? "text-orange-300/90" : strong ? "text-white" : "text-white/85"} print:text-black`}>
      {negative && cents !== 0 ? `(${formatCents(Math.abs(cents))})` : formatCents(shown)}
    </span>
  );
}

export function pctText(tenths: number | null): string {
  return tenths === null ? "—" : `${(tenths / 10).toFixed(1)}%`;
}

export type SalesTab = "summary" | "discounts" | "category" | "tax";

/** Links between the sales reports so the owner never hunts. Keeps the period. */
export function SalesTabs({ active, from, to }: { active: SalesTab; from: string; to: string }) {
  const q = new URLSearchParams({ period: "custom", from, to }).toString();
  const tabs: { id: SalesTab; label: string; href: string }[] = [
    { id: "summary", label: "Sales summary", href: `/admin/books/reports/sales-summary?${q}` },
    { id: "discounts", label: "Discounts & loyalty", href: `/admin/books/reports/discounts?${q}` },
    { id: "category", label: "By category", href: `/admin/books/reports/sales-by-category?${q}` },
    { id: "tax", label: "Tax owed", href: `/admin/books/reports/tax-liability?${q}` },
  ];
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="mr-1 text-xs font-medium uppercase tracking-wide text-white/45">Sales reports</span>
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

export function ledgerHref(account: string, from: string | null, to: string): string {
  const p: Record<string, string> = { entity: "greenway", account, to };
  if (from) p.from = from;
  return `/admin/books/ledger?${new URLSearchParams(p).toString()}`;
}

export function TieBox({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <div className={`mt-6 rounded-xl border p-3 text-xs ${ok ? "border-emerald-400/40 bg-emerald-400/[0.06]" : "border-orange-400/50 bg-orange-400/[0.08]"} print:border-black/30`}>
      <span className="font-semibold">{ok ? "✓ Ties to the books." : "✗ Does not tie to the books."}</span> <span className="text-white/70 print:text-black/70">{children}</span>
    </div>
  );
}
