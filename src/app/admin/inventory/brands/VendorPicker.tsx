"use client";
/**
 * VB S7: the vendor picker on /admin/inventory/brands.
 * A searchable, sortable list instead of a long dropdown. Each row reads
 * "Vendor · brands · on hand · no brand". Vendors with stock on hand are
 * shown first, and the rest stay hidden until "Show all vendors" is ticked.
 * Once a vendor is open, the picker folds to one line with a Change button.
 */
import Link from "next/link";
import { useMemo, useState } from "react";
import { pickerRows, type PickerRow, type PickerSort } from "@/lib/inventory/brand-fixer-core";

export function VendorPicker({
  rows,
  currentId,
  noVendor,
  noVendorHref,
}: {
  rows: PickerRow[];
  currentId: string | null;
  noVendor: number;
  noVendorHref: string;
}) {
  const [open, setOpen] = useState(!currentId);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<PickerSort>("stock");
  const [showAll, setShowAll] = useState(false);
  const shown = useMemo(() => pickerRows(rows, { q, sort, showAll }), [rows, q, sort, showAll]);
  const stocked = rows.filter((r) => r.onHand > 0).length;
  const current = rows.find((r) => r.id === currentId) ?? null;

  const CTL = "rounded border border-[var(--admin-border)] bg-[var(--admin-surface-2)] px-2 py-1 text-xs text-white";
  const num = "w-16 text-right tabular-nums";

  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--admin-border)] bg-[var(--admin-surface)] px-4 py-2.5" data-testid="vendor-picker-folded">
        <span className="text-xs uppercase tracking-wide text-[var(--admin-text-faint)]">Vendor</span>
        <span className="text-sm font-semibold text-white">{currentId === "none" ? "Products with no vendor" : current?.name ?? "Unknown vendor"}</span>
        {current && (
          <span className="text-xs text-[var(--admin-text-muted)] tabular-nums">
            {current.brands} brand{current.brands === 1 ? "" : "s"} · {current.onHand} on hand
            {current.missing > 0 ? ` · ${current.missing} with no brand` : ""}
          </span>
        )}
        <button type="button" onClick={() => setOpen(true)} className="ml-auto rounded-full border border-white/20 px-3 py-1 text-xs font-semibold text-white/90 hover:border-[var(--admin-accent)]">
          Change vendor
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-[var(--admin-border)] bg-[var(--admin-surface)]" data-testid="vendor-picker">
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--admin-border)] px-4 py-2.5">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Find a vendor..."
          aria-label="Find a vendor"
          className={`${CTL} min-w-[14rem] flex-1 text-sm`}
          autoFocus={!currentId}
        />
        <label className="flex items-center gap-1 text-xs text-[var(--admin-text-muted)]">
          Sort
          <select value={sort} onChange={(e) => setSort(e.target.value as PickerSort)} className={CTL} aria-label="Sort vendors">
            <option value="stock">Most on hand</option>
            <option value="missing">Most with no brand</option>
            <option value="name">A to Z</option>
          </select>
        </label>
        <label className="flex items-center gap-1.5 text-xs text-[var(--admin-text-muted)]">
          <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
          Show all vendors ({rows.length - stocked} with no stock)
        </label>
        {currentId && (
          <button type="button" onClick={() => setOpen(false)} className="text-xs text-[var(--admin-text-faint)] hover:text-white">
            Close
          </button>
        )}
      </div>
      <div className="flex items-center px-4 pt-2 text-[10px] uppercase tracking-wide text-[var(--admin-text-faint)]">
        <span className="flex-1">Vendor</span>
        <span className={num}>Brands</span>
        <span className={num}>On hand</span>
        <span className={num}>No brand</span>
      </div>
      <ul className="max-h-80 overflow-y-auto px-2 pb-2">
        {noVendor > 0 && !q && (
          <li>
            <Link href={noVendorHref} className="flex items-center rounded px-2 py-1.5 text-sm text-[var(--admin-gold)] hover:bg-white/5">
              <span className="flex-1">Products with no vendor</span>
              <span className={num}>-</span>
              <span className={num}>{noVendor}</span>
              <span className={num}>{noVendor}</span>
            </Link>
          </li>
        )}
        {shown.map((r) => (
          <li key={r.id}>
            <Link
              href={r.href}
              aria-current={r.id === currentId ? "true" : undefined}
              className={`flex items-center rounded px-2 py-1.5 text-sm hover:bg-white/5 ${r.id === currentId ? "bg-[var(--admin-accent)]/10 text-white" : r.onHand > 0 ? "text-white" : "text-white/45"}`}
            >
              <span className="flex-1 truncate">{r.name}</span>
              <span className={num}>{r.brands}</span>
              <span className={num}>{r.onHand}</span>
              <span className={`${num} ${r.missing > 0 ? "text-[var(--admin-gold)]" : "text-white/30"}`}>{r.missing}</span>
            </Link>
          </li>
        ))}
        {shown.length === 0 && <li className="px-2 py-3 text-xs text-[var(--admin-text-faint)]">No vendor matches{showAll ? "" : " among vendors with stock; tick Show all vendors to search everyone"}.</li>}
      </ul>
      <p className="border-t border-[var(--admin-border)] px-4 py-1.5 text-[11px] text-[var(--admin-text-faint)]">
        {shown.length} shown · {stocked} vendors have stock on hand. Counts are on-hand lots.
      </p>
    </div>
  );
}
