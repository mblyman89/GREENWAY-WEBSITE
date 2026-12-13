/**
 * Small shared pieces for the history reports (PR-8). Markup only.
 */
import Link from "next/link";

export type HistoryTab = "purchases" | "vendor_ledger" | "payments";

/** Links between the vendor history reports. Keeps the period. */
export function HistoryTabs({ active, from, to }: { active: HistoryTab; from: string; to: string }) {
  const q = new URLSearchParams({ period: "custom", from, to }).toString();
  const tabs: { id: HistoryTab; label: string; href: string }[] = [
    { id: "purchases", label: "Purchase history", href: `/admin/books/reports/purchase-journal?${q}` },
    { id: "vendor_ledger", label: "Vendor ledger", href: `/admin/books/reports/vendor-ledger?${q}` },
    { id: "payments", label: "Payment history", href: `/admin/books/reports/payment-history?${q}` },
  ];
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="mr-1 text-xs font-medium uppercase tracking-wide text-white/45">Vendor history</span>
      {tabs.map((t) => (
        <Link
          key={t.id}
          href={t.href}
          className={"rounded-full border px-3 py-1 text-xs " + (active === t.id ? "border-[var(--admin-gold)] bg-[var(--admin-gold)]/15 text-white" : "border-white/15 text-white/60 hover:text-white")}
        >
          {t.label}
        </Link>
      ))}
      <Link href={`/admin/books/reports/unpaid-bills?${new URLSearchParams({ period: "custom", to }).toString()}`} className="ml-auto text-xs text-white/50 underline hover:text-white">
        What you still owe →
      </Link>
    </div>
  );
}

export function fmtDate(d: string): string {
  const m = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${m[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}, ${d.slice(0, 4)}`;
}

/** The Journal report, opened on exactly one entry (its own date, its number). */
export function journalHref(no: number, date: string): string {
  return `/admin/books/reports/journal?${new URLSearchParams({ period: "custom", from: date, to: date, q: String(no) }).toString()}`;
}

export function Pill({ children, tone }: { children: React.ReactNode; tone: "green" | "gold" | "grey" | "orange" }) {
  const cls = {
    green: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200",
    gold: "border-[var(--admin-gold)]/50 bg-[var(--admin-gold)]/10 text-[var(--admin-gold)]",
    grey: "border-white/15 bg-white/[0.04] text-white/60",
    orange: "border-orange-400/50 bg-orange-400/10 text-orange-200",
  }[tone];
  return <span className={`inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide ${cls} print:border-black/30 print:text-black`}>{children}</span>;
}
