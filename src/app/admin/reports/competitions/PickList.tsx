"use client";

/**
 * COMP C5 - dual-pane pick list (the "transfer list" pattern used by enterprise
 * admin tools: available on the left with search + checkboxes, chosen on the
 * right as removable chips). Replaces native <select multiple>, where picks were
 * invisible and one stray click wiped them.
 *
 * Submits plain hidden inputs with the same `name`, so the server action and the
 * stored rules are unchanged. Picks that are no longer in the option list (e.g.
 * a brand that sold out) still show and can still be removed.
 */
import { useMemo, useState } from "react";

export type PickOption = { value: string; label: string; hint?: string };

export function PickList({
  name,
  title,
  options,
  initial,
  emptyMeaning = "No limit",
  help,
}: {
  name: string;
  title: string;
  options: PickOption[];
  initial: string[];
  emptyMeaning?: string;
  help?: string;
}) {
  const [picked, setPicked] = useState<string[]>(() => Array.from(new Set(initial)));
  const [q, setQ] = useState("");
  const label = useMemo(() => new Map(options.map((o) => [o.value, o.label])), [options]);
  const pickedSet = useMemo(() => new Set(picked), [picked]);
  const shown = useMemo(() => {
    const n = q.trim().toLowerCase();
    return n ? options.filter((o) => o.label.toLowerCase().includes(n) || (o.hint ?? "").toLowerCase().includes(n)) : options;
  }, [options, q]);

  const toggle = (v: string) => setPicked((p) => (p.includes(v) ? p.filter((x) => x !== v) : [...p, v]));
  const addShown = () => setPicked((p) => Array.from(new Set([...p, ...shown.map((o) => o.value)])));

  return (
    <fieldset className="flex flex-col gap-1 text-xs">
      <legend className="mb-1 font-semibold text-[var(--admin-text-faint)]">
        {title}
        {help ? (
          <span title={help} aria-label={help} className="ml-1 cursor-help rounded-full border border-white/25 px-1 text-[0.6rem] text-white/60">?</span>
        ) : null}
      </legend>
      {picked.map((v) => (
        <input key={v} type="hidden" name={name} value={v} />
      ))}
      <div className="grid gap-2 rounded-lg border border-white/10 bg-black/30 p-2">
        <div className="flex gap-2">
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={`Search ${options.length.toLocaleString("en-US")}…`}
            aria-label={`Search ${title}`}
            className="min-w-0 flex-1 rounded-md border border-white/10 bg-black/40 px-2 py-1 text-xs text-white"
          />
          {q.trim() && shown.length > 0 && shown.length <= 200 ? (
            <button type="button" onClick={addShown} className="rounded-md border border-white/15 px-2 text-[0.65rem] text-white/70 hover:bg-white/10">
              Add all {shown.length}
            </button>
          ) : null}
        </div>
        <ul className="max-h-40 overflow-y-auto" role="listbox" aria-multiselectable="true" aria-label={title}>
          {shown.length === 0 ? <li className="px-1 py-1 text-white/40">No matches</li> : null}
          {shown.map((o) => (
            <li key={o.value}>
              <label className="flex cursor-pointer items-center gap-2 rounded px-1 py-0.5 hover:bg-white/5">
                <input type="checkbox" checked={pickedSet.has(o.value)} onChange={() => toggle(o.value)} />
                <span className="text-white/85">{o.label}</span>
                {o.hint ? <span className="ml-auto text-[0.6rem] text-white/35">{o.hint}</span> : null}
              </label>
            </li>
          ))}
        </ul>
        <div className="border-t border-white/10 pt-2">
          <div className="mb-1 flex items-center justify-between">
            <span className="text-[0.65rem] font-bold uppercase tracking-[0.1em] text-white/55">
              Included ({picked.length})
            </span>
            {picked.length ? (
              <button type="button" onClick={() => setPicked([])} className="text-[0.65rem] text-white/50 underline hover:text-white">
                Clear all
              </button>
            ) : null}
          </div>
          {picked.length === 0 ? (
            <p className="text-[0.65rem] text-white/40">{emptyMeaning}</p>
          ) : (
            <ul className="flex flex-wrap gap-1">
              {picked.map((v) => (
                <li key={v} className="flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] py-0.5 pl-2 pr-1 text-[0.7rem] text-white">
                  {label.get(v) ?? "(no longer listed)"}
                  <button type="button" onClick={() => toggle(v)} aria-label={`Remove ${label.get(v) ?? v}`} className="rounded-full px-1 text-white/50 hover:bg-white/15 hover:text-white">
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </fieldset>
  );
}
