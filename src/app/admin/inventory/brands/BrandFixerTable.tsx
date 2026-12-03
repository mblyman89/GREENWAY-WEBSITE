"use client";
/**
 * VB S3: the tick-and-move table on /admin/inventory/brands.
 * Pick one or many (or a whole suggestion group with one click), choose a
 * brand (existing or new), press Move. The server action does every write.
 */
import Link from "next/link";
import { useMemo, useState } from "react";
import { useFormStatus } from "react-dom";

export type FixerTableRow = {
  id: string;
  productName: string;
  brandName: string | null;
  onHand: number;
  status: string;
  lotCode: string | null;
  posProductKey: string | null;
  /** Product page (live key) or Product onboarding (not live); null = no link. */
  productHref?: { href: string; label: string } | null;
};

export type FixerSuggestion = {
  key: string;
  kind: "existing" | "new" | "vendor";
  brandId: string | null;
  brandName: string;
  lotIds: string[];
  rebrandCount: number;
  reason: string;
  prefix: string | null;
};

export type FixerBrandOption = { id: string; name: string; note: string | null };

const BTN = "rounded-full border px-3 py-1 text-xs font-semibold transition";

function MoveButton({ count }: { count: number }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending || count === 0}
      className={`${BTN} border-[var(--admin-accent)] bg-[var(--admin-accent)] text-black disabled:opacity-40`}
    >
      {pending ? "Moving..." : `Move ${count} product${count === 1 ? "" : "s"}`}
    </button>
  );
}

export function BrandFixerTable({
  rows,
  suggestions,
  brands,
  hidden,
  action,
  hiddenCount,
}: {
  rows: FixerTableRow[];
  suggestions: FixerSuggestion[];
  brands: FixerBrandOption[];
  /** Filter state the action sends back. */
  hidden: Record<string, string>;
  action: (formData: FormData) => void | Promise<void>;
  /** Rows that match but are not shown (paging). */
  hiddenCount: number;
}) {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [brandId, setBrandId] = useState("");
  const [newBrand, setNewBrand] = useState("");
  const [prefix, setPrefix] = useState("");
  const visible = useMemo(() => new Set(rows.map((r) => r.id)), [rows]);
  const allOn = rows.length > 0 && rows.every((r) => picked.has(r.id));

  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const pickSuggestion = (s: FixerSuggestion) => {
    setPicked(new Set(s.lotIds));
    if (s.brandId) {
      setBrandId(s.brandId);
      setNewBrand("");
    } else {
      setBrandId("");
      setNewBrand(s.brandName);
    }
    setPrefix(s.prefix ?? "");
  };

  return (
    <div className="space-y-4">
      {suggestions.length > 0 && (
        <section className="rounded-2xl border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4">
          <h2 className="mb-1 text-sm font-black uppercase tracking-[0.14em] text-[var(--admin-text)]">Suggestions from the product names</h2>
          <p className="mb-3 text-xs text-[var(--admin-text-faint)]">
            Nothing changes until you press Move. &ldquo;Pick these&rdquo; ticks the products and fills in the brand; check them, then Move.
          </p>
          <ul className="space-y-2">
            {suggestions.map((s) => (
              <li key={s.key} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--admin-border)] px-3 py-2">
                <div className="min-w-0 flex-1 text-sm text-white/90">
                  <span className="mr-2 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white/70">
                    {s.kind === "existing" ? "Known brand" : s.kind === "new" ? "New brand?" : "Vendor's own"}
                  </span>
                  <strong>{s.brandName}</strong>: {s.reason}
                  {s.rebrandCount > 0 && <span className="ml-1 text-[var(--admin-gold)]">({s.rebrandCount} currently carry another brand)</span>}
                </div>
                <button type="button" onClick={() => pickSuggestion(s)} className={`${BTN} border-white/20 text-white/90 hover:border-[var(--admin-accent)]`}>
                  Pick these {s.lotIds.length}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <form action={action} className="space-y-3">
        {Object.entries(hidden).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <input type="hidden" name="prefix" value={prefix} />
        {[...picked].map((id) => (
          <input key={id} type="hidden" name="lot_ids" value={id} />
        ))}

        <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--admin-border)] bg-[var(--admin-surface-2)] p-3">
          <span className="text-sm font-semibold text-white">{picked.size} ticked</span>
          {picked.size > 0 && [...picked].some((id) => !visible.has(id)) && (
            <span className="text-xs text-[var(--admin-text-faint)]">(some are outside this view)</span>
          )}
          <span className="text-xs text-white/60">Move to</span>
          <select
            name="brand_id"
            value={brandId}
            onChange={(e) => {
              setBrandId(e.target.value);
              if (e.target.value) setNewBrand("");
            }}
            className="max-w-[18rem] rounded border border-[var(--admin-border)] bg-[var(--admin-surface)] px-2 py-1 text-xs text-white"
          >
            <option value="">Pick a brand...</option>
            {brands.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
                {b.note ? ` (${b.note})` : ""}
              </option>
            ))}
            <option value="__clear__">No brand (clear it)</option>
          </select>
          <span className="text-xs text-white/60">or new brand</span>
          <input
            name="new_brand"
            value={newBrand}
            onChange={(e) => {
              setNewBrand(e.target.value);
              if (e.target.value) setBrandId("");
            }}
            placeholder="e.g. Rove"
            maxLength={80}
            className="w-40 rounded border border-[var(--admin-border)] bg-[var(--admin-surface)] px-2 py-1 text-xs text-white"
          />
          <MoveButton count={picked.size} />
          {picked.size > 0 && (
            <button type="button" onClick={() => setPicked(new Set())} className={`${BTN} border-white/15 text-white/70`}>
              Clear ticks
            </button>
          )}
        </div>

        <div className="overflow-x-auto rounded-2xl border border-[var(--admin-border)]">
          <table className="w-full text-left text-sm">
            <thead className="bg-[var(--admin-surface-2)] text-xs uppercase tracking-wider text-white/60">
              <tr>
                <th className="w-10 px-3 py-2">
                  <input
                    type="checkbox"
                    aria-label="Tick every product shown"
                    checked={allOn}
                    onChange={() =>
                      setPicked((p) => {
                        const n = new Set(p);
                        if (allOn) rows.forEach((r) => n.delete(r.id));
                        else rows.forEach((r) => n.add(r.id));
                        return n;
                      })
                    }
                    className="h-4 w-4 accent-[var(--admin-accent)]"
                  />
                </th>
                <th className="px-3 py-2">Product</th>
                <th className="px-3 py-2">Brand now</th>
                <th className="px-3 py-2 text-right">On hand</th>
                <th className="px-3 py-2">Open</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className={`border-t border-[var(--admin-border)] ${picked.has(r.id) ? "bg-[var(--admin-accent)]/10" : ""}`}>
                  <td className="px-3 py-2">
                    <input type="checkbox" checked={picked.has(r.id)} onChange={() => toggle(r.id)} aria-label={`Tick ${r.productName}`} className="h-4 w-4 accent-[var(--admin-accent)]" />
                  </td>
                  <td className="px-3 py-2 text-white/90">
                    <button type="button" onClick={() => toggle(r.id)} className="text-left">
                      {r.productName}
                    </button>
                    {r.lotCode && <div className="text-[11px] text-white/40">Lot {r.lotCode}</div>}
                  </td>
                  <td className="px-3 py-2">{r.brandName ? <span className="text-white/80">{r.brandName}</span> : <span className="text-[var(--admin-gold)]">No brand</span>}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-white/80">{r.onHand}</td>
                  <td className="px-3 py-2 text-xs">
                    <Link href={`/admin/inventory/${r.id}`} className="text-[var(--admin-accent)] hover:underline">
                      Lot
                    </Link>
                    {r.productHref && (
                      <>
                        {" · "}
                        <Link href={r.productHref.href} className="text-[var(--admin-accent)] hover:underline">
                          {r.productHref.label}
                        </Link>
                      </>
                    )}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-center text-sm text-[var(--admin-text-faint)]">
                    Nothing matches these filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {hiddenCount > 0 && <p className="text-xs text-[var(--admin-text-faint)]">{hiddenCount} more match; narrow the filters or use the next page.</p>}
      </form>
    </div>
  );
}
