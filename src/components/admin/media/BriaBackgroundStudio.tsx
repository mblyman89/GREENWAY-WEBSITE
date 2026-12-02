"use client";
/* eslint-disable @next/next/no-img-element -- previews of Media pictures (any host) */

/**
 * D300 - BRIA background studio: every BRIA background tool on one picture.
 * Used by the newsletter canvas, Print Studio, Banner Studio, Merch Studio
 * and the Media library. The result is saved to Media as a NEW file;
 * `onUse` swaps it in where the studio needs it.
 */
import { useEffect, useRef, useState } from "react";
import { BRIA_TOOLS, briaTool, type BriaModel, type BriaTool } from "@/lib/media/bria-core";
import { briaRunAction, briaStatusAction, type BriaPlace } from "@/app/admin/media/bria-actions";
import type { RmbgStatus } from "@/lib/media/rmbg-free-core";

const chip = (on: boolean) =>
  `rounded-full px-2.5 py-1 text-[0.7rem] font-semibold ${on ? "bg-[var(--admin-accent)] text-black" : "bg-white/10 text-white/80 hover:bg-white/20"} disabled:opacity-40`;
const field = "w-full rounded border border-white/15 bg-black/40 p-1.5 text-xs text-white";
const checker = "bg-[repeating-conic-gradient(#555_0_25%,#333_0_50%)] bg-[length:12px_12px]";

export function BriaBackgroundStudio({
  src,
  title,
  place,
  entityId,
  onUse,
  useLabel = "Use it",
  compact = false,
}: {
  src: string | null;
  title?: string;
  place: BriaPlace;
  entityId?: string;
  onUse?: (url: string, transparent: boolean) => void;
  useLabel?: string;
  compact?: boolean;
}) {
  const [status, setStatus] = useState<RmbgStatus | null>(null);
  const ready = status === null ? null : status.free || status.paid;
  const [engine, setEngine] = useState<"free" | "paid" | null>(null);
  const [open, setOpen] = useState(!compact);
  const [tool, setTool] = useState<BriaTool>("cutout");
  const [model, setModel] = useState<BriaModel>("RMBG2");
  const [keep, setKeep] = useState("");
  const [hardEdge, setHardEdge] = useState(0);
  const [trim, setTrim] = useState(false);
  const [preserveAlpha, setPreserveAlpha] = useState(true);
  const [prompt, setPrompt] = useState("");
  const [avoid, setAvoid] = useState("");
  const [mode, setMode] = useState<"fast" | "base" | "high_control" | "fibo2">("high_control");
  const [blur, setBlur] = useState(3);
  const [padding, setPadding] = useState(24);
  const [color, setColor] = useState("#ffffff");
  const [useColor, setUseColor] = useState(false);
  const [shadowType, setShadowType] = useState<"regular" | "float">("regular");
  const [shadowStrength, setShadowStrength] = useState(60);
  const [forceDetect, setForceDetect] = useState(false);
  const [moderate, setModerate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ url: string; transparent: boolean; note: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [bg, setBg] = useState<"check" | "white" | "black" | "green">("check");
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    void briaStatusAction().then((r) => alive.current && setStatus(r)).catch(() => alive.current && setStatus({ free: false, paid: false, hfToken: false, order: [] }));
    return () => {
      alive.current = false;
    };
  }, []);
  // A new picture clears the last result (adjusting state while rendering, not in an effect).
  const [seenSrc, setSeenSrc] = useState(src);
  if (seenSrc !== src) {
    setSeenSrc(src);
    setResult(null);
    setErr(null);
  }

  const def = briaTool(tool);
  const paid = Boolean(status?.paid);
  // D301: the free RMBG 2.0 does the plain cut-out; the other tools are BRIA's paid API.
  const freeOnly = !paid;
  const eng = engine ?? status?.order[0] ?? "free";
  const needsPaid = (t: BriaTool) => t !== "cutout";
  const cutLike = tool === "cutout" || tool === "product" || tool === "shadow";
  const run = async () => {
    if (!src) return;
    setBusy(true);
    setErr(null);
    setResult(null);
    const opts = {
      model,
      keep: tool === "cutout" ? keep : "",
      hardEdge: cutLike ? hardEdge : 0,
      trim: cutLike && trim,
      preserveAlpha,
      prompt,
      avoid,
      mode,
      blur,
      padding,
      color: tool === "packshot" || (tool === "shadow" && useColor) ? color : "",
      shadowType,
      shadowStrength,
      forceDetect,
      moderate,
    };
    const r = await briaRunAction({ tool, url: src, opts, title, place, entityId, engine: paid && status?.free ? eng : null }).catch((e: unknown) => ({ ok: false as const, error: e instanceof Error ? e.message : "That did not work." }));
    if (!alive.current) return;
    setBusy(false);
    if (!r.ok) return setErr(r.error);
    setResult({ url: r.url, transparent: r.transparent, note: r.note });
  };

  const bgClass = bg === "check" ? checker : bg === "white" ? "bg-white" : bg === "black" ? "bg-black" : "bg-[#1f5130]";

  if (ready === false) {
    return <p className="text-[0.7rem] text-white/50" data-testid="bria-off">RMBG 2.0 is switched off (<code>RMBG_ENGINE=off</code>) and BRIA&apos;s paid API is not connected.</p>;
  }
  if (compact && !open) {
    return (
      <button type="button" className={chip(false)} disabled={!src || ready === null} onClick={() => setOpen(true)} data-testid="bria-open">
        ✨ BRIA background tools
      </button>
    );
  }
  return (
    <div className="space-y-2 rounded-lg border border-white/10 bg-black/30 p-2 text-xs text-white" data-testid="bria-studio">
      <div className="flex items-center justify-between">
        <p className="font-semibold">✨ BRIA background tools <span className="font-normal text-white/50">· RMBG 2.0{freeOnly ? " (free)" : ""}</span></p>
        {compact ? <button type="button" className="text-white/50 hover:text-white" onClick={() => setOpen(false)}>✕</button> : null}
      </div>
      {!src ? <p className="text-white/50">Pick a picture first.</p> : null}
      <div className="flex flex-wrap gap-1">
        {BRIA_TOOLS.map((t) => (
          <button key={t.key} type="button" title={freeOnly && needsPaid(t.key) ? `${t.help} (needs BRIA's paid API - BRIA_API_TOKEN)` : t.help} disabled={busy || (freeOnly && needsPaid(t.key))} className={chip(tool === t.key)} onClick={() => { setTool(t.key); setResult(null); setErr(null); }}>
            {t.label}
          </button>
        ))}
      </div>
      <p className="text-white/60">{def.help}</p>
      {status?.free && paid && tool === "cutout" && !keep.trim() && model === "RMBG2" ? (
        <div className="flex flex-wrap items-center gap-1" data-testid="rmbg-engine">
          <span className="text-white/60">Engine</span>
          <button type="button" className={chip(eng === "free")} onClick={() => setEngine("free")} title="Open RMBG 2.0 on BRIA's free Hugging Face Space ($0; daily GPU allowance)">Free RMBG 2.0</button>
          <button type="button" className={chip(eng === "paid")} onClick={() => setEngine("paid")} title="BRIA's paid API ($0.018 a picture)">BRIA API (paid)</button>
          <span className="text-white/40">the other one is the backup</span>
        </div>
      ) : null}
      {freeOnly ? (
        <p className="text-[0.65rem] text-white/45" data-testid="rmbg-free-note">
          Free RMBG 2.0 (BRIA&apos;s free Hugging Face Space, $0).{status?.hfToken ? " Using your Hugging Face token's daily allowance." : " Add a free Hugging Face token as HF_TOKEN for a daily allowance."} Finest edges, Keep only and the other tools need BRIA&apos;s paid API.
        </p>
      ) : null}

      {tool === "cutout" || tool === "product" ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-white/60">Model</span>
          <button type="button" className={chip(model === "RMBG2")} onClick={() => setModel("RMBG2")} title="RMBG 2.0 - under a second">RMBG 2.0 (fast)</button>
          <button type="button" className={chip(model === "RMBG3")} disabled={freeOnly || (tool === "cutout" && !!keep.trim())} onClick={() => setModel("RMBG3")} title="RMBG 3.0 - cleanest hair, fur, glass and smoke; a few seconds">Finest edges (RMBG 3.0)</button>
        </div>
      ) : null}
      {tool === "cutout" ? (
        <label className="block">
          <span className="text-white/60">Keep only (optional, guided cut-out)</span>
          <input value={keep} disabled={freeOnly} onChange={(e) => { setKeep(e.target.value); if (e.target.value.trim()) setModel("RMBG2"); }} placeholder="e.g. only the jar · the person and the dog · without the price tag" className={field} />
        </label>
      ) : null}
      {tool === "replace" ? (
        <div className="space-y-1">
          <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={2} placeholder="New background: a warm wooden dispensary counter, soft window light…" className={field} />
          <input value={avoid} onChange={(e) => setAvoid(e.target.value)} placeholder="Keep out (optional): people, text, smoke…" className={field} />
          <div className="flex flex-wrap gap-1">
            {([["fast", "Fast"], ["base", "Balanced"], ["high_control", "Most faithful"], ["fibo2", "Fibo 2 (richest)"]] as const).map(([k, l]) => (
              <button key={k} type="button" className={chip(mode === k)} onClick={() => setMode(k)}>{l}</button>
            ))}
          </div>
        </div>
      ) : null}
      {tool === "blur" ? (
        <label className="flex items-center gap-2"><span className="text-white/60">Blur</span><input type="range" min={1} max={5} value={blur} onChange={(e) => setBlur(Number(e.target.value))} /><span>{blur}</span></label>
      ) : null}
      {tool === "crop" ? (
        <label className="flex items-center gap-2"><span className="text-white/60">Padding</span><input type="range" min={0} max={200} step={4} value={padding} onChange={(e) => setPadding(Number(e.target.value))} /><span>{padding}px</span></label>
      ) : null}
      {tool === "packshot" ? (
        <label className="flex items-center gap-2"><span className="text-white/60">Background colour</span><input type="color" value={color} onChange={(e) => setColor(e.target.value)} /></label>
      ) : null}
      {tool === "shadow" ? (
        <div className="space-y-1">
          <div className="flex flex-wrap gap-1">
            <button type="button" className={chip(shadowType === "regular")} onClick={() => setShadowType("regular")}>Drop shadow</button>
            <button type="button" className={chip(shadowType === "float")} onClick={() => setShadowType("float")}>Floating shadow</button>
          </div>
          <label className="flex items-center gap-2"><span className="text-white/60">Strength</span><input type="range" min={0} max={100} value={shadowStrength} onChange={(e) => setShadowStrength(Number(e.target.value))} /><span>{shadowStrength}</span></label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={useColor} onChange={(e) => setUseColor(e.target.checked)} /><span>Fill the background</span>{useColor ? <input type="color" value={color} onChange={(e) => setColor(e.target.value)} /> : <span className="text-white/50">(stays see-through)</span>}</label>
        </div>
      ) : null}
      {cutLike ? (
        <div className="space-y-1">
          <label className="flex items-center gap-2" title="0 keeps BRIA's soft, natural edges. Higher makes every pixel solid or clear (crisp for print and stickers).">
            <span className="text-white/60">Edges</span>
            <input type="range" min={0} max={250} step={10} value={hardEdge} onChange={(e) => setHardEdge(Number(e.target.value))} />
            <span>{hardEdge ? `hard (${hardEdge})` : "soft (natural)"}</span>
          </label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={trim} onChange={(e) => setTrim(e.target.checked)} /> Trim the empty border</label>
        </div>
      ) : null}
      <details className="text-white/70">
        <summary className="cursor-pointer">More options</summary>
        <div className="mt-1 space-y-1">
          <label className="flex items-center gap-2"><input type="checkbox" checked={preserveAlpha} onChange={(e) => setPreserveAlpha(e.target.checked)} /> Keep see-through parts the picture already has</label>
          {tool !== "cutout" && tool !== "blur" && tool !== "erase-fg" ? <label className="flex items-center gap-2"><input type="checkbox" checked={forceDetect} onChange={(e) => setForceDetect(e.target.checked)} /> Always look for a background (busy product shots)</label> : null}
          <label className="flex items-center gap-2"><input type="checkbox" checked={moderate} onChange={(e) => setModerate(e.target.checked)} /> BRIA content check (refuse unsafe pictures)</label>
        </div>
      </details>

      <button type="button" disabled={!src || busy || (tool === "replace" && !prompt.trim())} className="rounded-full bg-[var(--admin-accent)] px-3 py-1 font-bold text-black disabled:opacity-40" onClick={() => void run()} data-testid="bria-run">
        {busy ? (eng === "free" || freeOnly ? "RMBG 2.0 is working (free queue)…" : "BRIA is working…") : `Run ${def.label.replace(/^\S+\s/, "")}`}
      </button>
      {err ? <p className="text-red-300">{err}</p> : null}
      {result ? (
        <div className="space-y-1 border-t border-white/10 pt-2">
          <div className="flex gap-2">
            {src ? <img src={src} alt="Before" className={`h-24 w-24 rounded object-contain ${checker}`} /> : null}
            <img src={result.url} alt="After" className={`h-24 w-24 rounded object-contain ${bgClass}`} />
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-white/50">Check on</span>
            {(["check", "white", "black", "green"] as const).map((k) => (
              <button key={k} type="button" className={chip(bg === k)} onClick={() => setBg(k)}>{k === "check" ? "checks" : k}</button>
            ))}
          </div>
          <p className="text-[var(--admin-accent)]">{result.note} Saved to Media as a new file (the original is kept).</p>
          <div className="flex flex-wrap gap-1">
            {onUse ? <button type="button" className="rounded-full bg-white/20 px-3 py-1 font-semibold" onClick={() => onUse(result.url, result.transparent)}>{useLabel}</button> : null}
            <a href={result.url} target="_blank" rel="noreferrer" className="rounded-full bg-white/10 px-3 py-1">Open full size</a>
          </div>
        </div>
      ) : null}
    </div>
  );
}
