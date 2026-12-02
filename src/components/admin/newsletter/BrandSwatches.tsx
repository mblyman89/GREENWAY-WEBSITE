"use client";

/**
 * D298: "make it easier to use my brand colors from the website's brand
 * editor". One-click swatches (Branding > Brand kit colours) next to every
 * colour picker in the newsletter header & footer editor.
 */
export type BrandSwatch = { label: string; hex: string };

export function BrandSwatches({ colors, value, onPick }: { colors: BrandSwatch[]; value?: string; onPick: (hex: string) => void }) {
  if (!colors.length) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-1" data-testid="brand-swatches">
      {colors.map((c) => {
        const on = (value || "").toLowerCase() === c.hex.toLowerCase();
        return (
          <button
            key={c.label}
            type="button"
            onClick={() => onPick(c.hex)}
            title={`${c.label} (${c.hex})`}
            aria-label={`Use brand colour ${c.label}`}
            className={`h-6 w-6 rounded-full border ${on ? "border-2 border-[var(--admin-accent)] ring-2 ring-[var(--admin-accent)]/40" : "border-white/30 hover:scale-110"} transition`}
            style={{ background: c.hex }}
          />
        );
      })}
    </span>
  );
}
