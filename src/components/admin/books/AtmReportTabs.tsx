/**
 * AtmReportTabs (ATM-R1) — one row of links between the ATM business's reports
 * so the owner never hunts. Keeps the period. The P&L, cash flow and journal
 * open on the ATM business's own books (entity=atm).
 */
import Link from "next/link";

export type AtmTab = "activity" | "pl" | "cash" | "journal" | "machine";

export function atmReportLinks(from: string, to: string): { id: AtmTab; label: string; href: string }[] {
  const q = new URLSearchParams({ period: "custom", from, to }).toString();
  const qa = new URLSearchParams({ period: "custom", from, to, entity: "atm" }).toString();
  return [
    { id: "activity", label: "ATM activity", href: `/admin/books/reports/atm-activity?${q}` },
    { id: "pl", label: "ATM profit & loss", href: `/admin/books/reports/pl-by-month?${qa}` },
    { id: "cash", label: "ATM cash flow", href: `/admin/books/reports/cash-flow?${qa}` },
    { id: "journal", label: "ATM journal", href: `/admin/books/reports/journal?${qa}` },
    { id: "machine", label: "ATM screen", href: "/admin/atm?tab=transactions" },
  ];
}

export function AtmReportTabs({ active, from, to }: { active: AtmTab; from: string; to: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="mr-1 text-xs font-medium uppercase tracking-wide text-white/45">ATM reports</span>
      {atmReportLinks(from, to).map((t) => (
        <Link
          key={t.id}
          href={t.href}
          className={
            "rounded-full border px-3 py-1 text-xs " +
            (active === t.id ? "border-[var(--admin-gold)] bg-[var(--admin-gold)]/15 text-white" : "border-white/15 text-white/60 hover:text-white")
          }
        >
          {t.label}
        </Link>
      ))}
    </div>
  );
}
