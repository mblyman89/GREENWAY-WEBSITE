"use client";

/**
 * FrameHeaderCanvas: D297, widened in D298 to the footer too.
 *
 * A 600 px wide canvas (the real email width, shown bigger when there is
 * room) with boxes you drag, resize and style. D298 adds:
 *  - any font: inbox-safe ones, the owner's uploaded fonts and the Google
 *    library (the same fonts as the rest of the site's editors);
 *  - weight Thin..Black plus "extra thickness", and **stars** for heavy words;
 *  - brand-kit colour swatches;
 *  - a Line object (its height IS its thickness, so it can sit right under
 *    the words above it);
 *  - the footer canvas: social icons, the four warnings and the
 *    unsubscribe/legal box (those two can be moved and sized, never deleted).
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from "react";
import { Button, Input, Select, Textarea } from "@/components/admin/ui";
import { AllFontOptions } from "@/components/admin/fonts/AllFontOptions";
import { FONT_OPTIONS, webFontCss } from "@/lib/cms/fonts";
import { REQUIRED_WARNINGS } from "@/lib/marketing/campaign-rules-core";
import {
  BOX_MAX,
  BOX_TEXT_MAX,
  FRAME_FONTS,
  FRAME_TEXT_PX_MAX,
  FRAME_WEIGHTS,
  BOX_BORDER_MAX,
  BOX_BORDER_STYLES,
  BOX_PAD_MAX,
  PILL_RADIUS,
  boxPlateCss,
  strokeShadow,
  HEADER_H_MIN,
  HEADER_W,
  LINE_MAX,
  SAFE_FONT_KEYS,
  frameFontStack,
  heavyShadow,
  isSafeFont,
  newBox,
  starParts,
  type BoxKind,
  type FrameBox,
} from "@/lib/cms/newsletter-frame-core";
import { BrandSwatches, type BrandSwatch } from "./BrandSwatches";

const LABEL = "block text-[0.68rem] font-black uppercase tracking-[0.12em] text-[var(--admin-text-faint)]";
type Look = { card: string; text: string; muted: string };
type Bg = { image: string; color: string; tint: string; tintPct: number };
/** What the footer boxes show on the canvas (the real words, so sizing is honest). */
export type FooterPreview = { socials: { key: string; icon: string }[]; legal: string[]; unsubscribe: string; fine: string };

/** Site-library ids are next/font only; the canvas offers their Google-library twins instead. */
const SITE_IDS = FONT_OPTIONS.map((f) => f.id);
const isFine = (k: BoxKind) => k === "warnings" || k === "legal";

function textStyle(b: FrameBox, look: Look, fine: string): CSSProperties {
  const col = b.color || (b.kind === "meta" ? look.muted : isFine(b.kind) ? fine : look.text);
  const sh = [heavyShadow(b.heavy, col), strokeShadow(b.stroke, b.strokeColor)].filter(Boolean).join(",");
  return {
    margin: 0,
    fontFamily: frameFontStack(b.font),
    fontSize: b.size,
    lineHeight: b.lineHeight / 100,
    color: col,
    fontWeight: b.weight,
    fontStyle: b.italic ? "italic" : "normal",
    textAlign: b.align,
    letterSpacing: b.letterSpacing,
    textTransform: b.upper ? "uppercase" : "none",
    textShadow: sh || undefined,
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
  };
}

/** D299: the same tint / border / corners / padding as the email (boxPlateCss), as React style. */
function plateStyle(b: FrameBox, look: Look, fine: string): CSSProperties | null {
  const col = b.color || (b.kind === "meta" ? look.muted : isFine(b.kind) ? fine : look.text);
  const css = boxPlateCss(b, col);
  if (!css) return null;
  const out: Record<string, string> = {};
  for (const part of css.split(";")) {
    const i = part.indexOf(":");
    if (i > 0) out[part.slice(0, i).replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase())] = part.slice(i + 1);
  }
  return out as CSSProperties;
}

/** **stars** = heavy words, same as the email. */
function Stars({ b, color }: { b: FrameBox; color: string }) {
  return (
    <>
      {starParts(b.text).map((p, i) =>
        p.strong ? (
          <strong key={i} style={{ fontWeight: 900, textShadow: heavyShadow(Math.max(1, b.heavy), color) }}>{p.t}</strong>
        ) : (
          <span key={i}>{p.t}</span>
        ),
      )}
    </>
  );
}

/** Boxes that share height on the canvas sit side by side in the email; warn if they also overlap sideways. */
export function overlapping(boxes: FrameBox[]): boolean {
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) return true;
    }
  return false;
}

/** The next free "<prefix><n>" id. */
function freshId(boxes: FrameBox[], prefix: string): string {
  const used = new Set(boxes.map((b) => b.id));
  let n = boxes.length + 1;
  while (used.has(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}

export function FrameHeaderCanvas({
  part = "header",
  boxes,
  height,
  maxH,
  bg,
  setBoxes,
  setHeight,
  look,
  logoSrc,
  meta = "",
  footer,
  brandColors = [],
  disabled,
}: {
  part?: "header" | "footer";
  boxes: FrameBox[];
  height: number;
  maxH: number;
  bg: Bg;
  setBoxes: (next: FrameBox[], height?: number) => void;
  setHeight: (h: number) => void;
  look: Look;
  logoSrc: string;
  meta?: string;
  footer?: FooterPreview;
  brandColors?: BrandSwatch[];
  disabled: boolean;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [sel, setSel] = useState<string | null>(boxes[0]?.id ?? null);
  const drag = useRef<{ id: string; mode: "move" | "size"; sx: number; sy: number; b: FrameBox } | null>(null);
  const H = height;
  const cur = boxes.find((b) => b.id === sel) ?? null;
  const prefix = part === "footer" ? "f" : "b";
  const fine = footer?.fine || "#8a8a8a";
  const fontCss = useMemo(() => webFontCss(boxes.map((b) => b.font).filter((f) => !isSafeFont(f))), [boxes]);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(Math.min(1.6, Math.max(0.4, (el.clientWidth - 2) / HEADER_W))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fit = (b: FrameBox): FrameBox => {
    const w = Math.round(Math.min(HEADER_W, Math.max(b.kind === "line" ? 10 : 20, b.w)));
    const h = b.kind === "line" ? Math.round(Math.min(LINE_MAX, Math.max(1, b.h))) : Math.round(Math.min(maxH, Math.max(6, b.h)));
    return { ...b, w, h, x: Math.round(Math.min(HEADER_W - w, Math.max(0, b.x))), y: Math.round(Math.min(maxH - h, Math.max(0, b.y))) };
  };
  const put = (id: string, patch: Partial<FrameBox>) => setBoxes(boxes.map((b) => (b.id === id ? fit({ ...b, ...patch }) : b)));
  const add = (kind: BoxKind) => {
    if (boxes.length >= BOX_MAX) return;
    const id = freshId(boxes, prefix);
    const bottom = boxes.reduce((m, b) => Math.max(m, b.y + b.h), 0);
    const nb = newBox(kind, id, { y: Math.min(bottom + (kind === "line" ? 2 : 8), Math.max(0, maxH - 40)), ...(kind === "text" && part === "footer" ? { size: 13, weight: 400 } : {}) }, maxH);
    setBoxes([...boxes, nb], Math.min(maxH, Math.max(H, nb.y + nb.h + 10)));
    setSel(id);
  };
  const remove = (id: string) => {
    const b = boxes.find((x) => x.id === id);
    if (!b || isFine(b.kind)) return;
    setBoxes(boxes.filter((x) => x.id !== id));
    setSel(null);
  };
  const copy = (b: FrameBox) => {
    if (boxes.length >= BOX_MAX) return;
    const id = freshId(boxes, prefix);
    setBoxes([...boxes, fit({ ...b, id, y: b.y + b.h + (b.kind === "line" ? 4 : 6) })]);
    setSel(id);
  };

  const down = (e: RPointerEvent, b: FrameBox, mode: "move" | "size") => {
    if (disabled) return;
    e.stopPropagation();
    e.preventDefault();
    setSel(b.id);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { id: b.id, mode, sx: e.clientX, sy: e.clientY, b };
  };
  const move = (e: RPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = (e.clientX - d.sx) / scale;
    const dy = (e.clientY - d.sy) / scale;
    if (d.mode === "move") {
      let x = d.b.x + dx;
      // Snap to the centre line (within 6 px).
      if (Math.abs(x + d.b.w / 2 - HEADER_W / 2) < 6) x = (HEADER_W - d.b.w) / 2;
      put(d.id, { x, y: d.b.y + dy });
    } else put(d.id, d.b.kind === "line" ? { w: d.b.w + dx } : { w: d.b.w + dx, h: d.b.h + dy });
  };
  const up = () => {
    drag.current = null;
  };
  const nudge = (e: React.KeyboardEvent) => {
    if (!cur || disabled) return;
    const step = e.shiftKey ? 10 : 1;
    const m: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (m[e.key]) {
      e.preventDefault();
      put(cur.id, { x: cur.x + m[e.key][0], y: cur.y + m[e.key][1] });
    } else if ((e.key === "Delete" || e.key === "Backspace") && (e.target as HTMLElement).tagName !== "TEXTAREA" && (e.target as HTMLElement).tagName !== "INPUT") {
      e.preventDefault();
      remove(cur.id);
    }
  };

  const bgStyle: CSSProperties = {
    width: HEADER_W,
    height: H,
    background: bg.color || look.card,
    backgroundImage: bg.image ? `url("${bg.image}")` : undefined,
    backgroundSize: "cover",
    backgroundPosition: "center",
    transform: `scale(${scale})`,
    transformOrigin: "top left",
  };

  const draw = (b: FrameBox) => {
    switch (b.kind) {
      case "logo":
        // eslint-disable-next-line @next/next/no-img-element
        return logoSrc ? <img src={logoSrc} alt="" draggable={false} style={{ display: "block", width: "100%", maxWidth: b.w, height: "auto", margin: b.align === "left" ? 0 : "0 auto" }} /> : <p style={textStyle(b, look, fine)}>Logo</p>;
      case "line":
        return <div style={{ borderTop: `${b.h}px ${b.lineStyle} ${b.color || look.muted}`, height: 0 }} />;
      case "social": {
        const icons = footer?.socials ?? [];
        return (
          <div style={{ display: "flex", gap: 12, justifyContent: b.align === "left" ? "flex-start" : b.align === "right" ? "flex-end" : "center" }}>
            {icons.length ? (
              // eslint-disable-next-line @next/next/no-img-element
              icons.map((s) => <img key={s.key} src={s.icon} alt="" draggable={false} width={b.size} height={b.size} style={{ width: b.size, height: b.size }} />)
            ) : (
              <p style={textStyle({ ...b, size: 12 }, look, fine)}>Social icons (turn them on under Footer)</p>
            )}
          </div>
        );
      }
      case "warnings":
        return <p style={textStyle(b, look, fine)}>{REQUIRED_WARNINGS.join("\n")}</p>;
      case "legal":
        return (
          <p style={textStyle(b, look, fine)}>
            {(footer?.legal ?? []).join("\n")}
            {"\n"}
            <span style={{ textDecoration: "underline" }}>{footer?.unsubscribe ?? "Unsubscribe"}</span>
          </p>
        );
      case "meta":
        return <p style={textStyle(b, look, fine)}>{meta || "Issue 1 · Sunday, June 7, 2026"}</p>;
      default:
        return (
          <p style={textStyle(b, look, fine)}>
            {b.text ? <Stars b={b} color={b.color || look.text} /> : " "}
          </p>
        );
    }
  };

  const full = disabled || boxes.length >= BOX_MAX;
  return (
    <div className="space-y-3" data-testid={part === "footer" ? "frame-footer-canvas" : "frame-header-canvas"}>
      {fontCss ? <style>{fontCss}</style> : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="confirm" onClick={() => add("text")} disabled={full}>+ Text box</Button>
        <Button type="button" size="sm" variant="neutral" onClick={() => add("line")} disabled={full} title="A thin line. Its height is its thickness, so it can sit right under the words above.">+ Line</Button>
        <Button type="button" size="sm" variant="neutral" onClick={() => add("logo")} disabled={full || boxes.some((b) => b.kind === "logo")}>+ Logo</Button>
        {part === "header" ? (
          <Button type="button" size="sm" variant="neutral" onClick={() => add("meta")} disabled={full || boxes.some((b) => b.kind === "meta")}>+ Issue &amp; date</Button>
        ) : (
          <Button type="button" size="sm" variant="neutral" onClick={() => add("social")} disabled={full || boxes.some((b) => b.kind === "social")}>+ Social icons</Button>
        )}
        <span className="text-xs text-[var(--admin-text-faint)]">Drag to move, drag the corner to resize. Arrow keys nudge (Shift = 10 px).</span>
      </div>

      <div ref={wrap} className="overflow-hidden rounded-[var(--admin-radius-md)] border border-[var(--admin-border)] bg-[repeating-conic-gradient(#222_0_25%,#2a2a2a_0_50%)] bg-[length:16px_16px]" style={{ height: H * scale + 2 }}>
        <div tabIndex={0} onKeyDown={nudge} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerDown={() => setSel(null)} className="relative outline-none" style={bgStyle}>
          {bg.image && bg.tintPct > 0 ? <div className="pointer-events-none absolute inset-0" style={{ background: bg.tint, opacity: bg.tintPct / 100 }} /> : null}
          <div className="pointer-events-none absolute inset-y-0 left-1/2 border-l border-dashed border-white/10" />
          {boxes.map((b) => {
            const on = b.id === sel;
            // A line is only a few px tall: give it a taller invisible grab area.
            const grab = b.kind === "line" ? Math.max(0, Math.round((12 - b.h) / 2)) : 0;
            return (
              <div
                key={b.id}
                onPointerDown={(e) => down(e, b, "move")}
                className={`absolute select-none ${disabled ? "" : "cursor-move"} ${on ? "outline outline-2 outline-[var(--admin-accent)]" : "outline-dashed outline-1 outline-white/25 hover:outline-white/60"}`}
                style={{ left: b.x, top: b.y - grab, width: b.w, height: b.h + grab * 2, paddingTop: grab, overflow: "hidden" }}
              >
                {(() => {
                  const ps = plateStyle(b, look, fine);
                  return ps ? <div style={ps}>{draw(b)}</div> : draw(b);
                })()}
                {on && !disabled ? (
                  <span onPointerDown={(e) => down(e, b, "size")} className={`absolute ${b.kind === "line" ? "-right-1.5 top-1/2 -translate-y-1/2 cursor-ew-resize" : "-bottom-1.5 -right-1.5 cursor-nwse-resize"} h-3.5 w-3.5 rounded-sm border-2 border-black bg-[var(--admin-accent)]`} title="Drag to resize" />
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
      {overlapping(boxes.filter((b) => b.kind !== "line")) ? <p className="text-xs text-[var(--admin-orange)]">Two boxes overlap. Email apps cannot stack words on top of each other, so overlapping boxes are placed side by side in the email. Check the preview.</p> : null}
      <p className="text-xs text-[var(--admin-text-faint)]">
        Text stays real text (readable with pictures off). Text over {FRAME_TEXT_PX_MAX} px is not allowed, so the required warnings stay at least 10% of the biggest words.
        {part === "footer" ? " The four warnings and the unsubscribe box are required: move, size and colour them freely, but they can't be deleted or shrunk below 11 px." : ""}
      </p>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1">
          <span className={LABEL}>{part === "footer" ? "Footer" : "Header"} height ({HEADER_H_MIN}-{maxH} px)</span>
          <Input type="number" min={HEADER_H_MIN} max={maxH} value={H} onChange={(e) => setHeight(Math.min(maxH, Math.max(HEADER_H_MIN, Number(e.target.value) || HEADER_H_MIN)))} />
        </label>
        <div className="flex items-end">
          <Button type="button" size="sm" variant="neutral" disabled={disabled || !boxes.length} onClick={() => setHeight(Math.min(maxH, Math.max(HEADER_H_MIN, boxes.reduce((m, b) => Math.max(m, b.y + b.h), 0) + 12)))}>Fit height to the boxes</Button>
        </div>
      </div>

      {cur ? <BoxPanel b={cur} maxH={maxH} put={(p) => put(cur.id, p)} remove={() => remove(cur.id)} copy={() => copy(cur)} brandColors={brandColors} disabled={disabled} /> : <p className="text-xs text-[var(--admin-text-faint)]">Click a box to change its words, font, weight, size and colour.</p>}
    </div>
  );
}

/** Font <select>: inbox-safe first, then uploaded fonts and the Google library. */
export function FrameFontSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)}>
      <optgroup label="Works in every inbox">
        {SAFE_FONT_KEYS.map((k) => (
          <option key={k} value={k}>{FRAME_FONTS[k].label}</option>
        ))}
      </optgroup>
      <AllFontOptions value={value} skip={SITE_IDS} noSystem />
    </Select>
  );
}

function BoxPanel({ b, maxH, put, remove, copy, brandColors, disabled }: { b: FrameBox; maxH: number; put: (p: Partial<FrameBox>) => void; remove: () => void; copy: () => void; brandColors: BrandSwatch[]; disabled: boolean }) {
  const num = (k: keyof FrameBox, label: string, min: number, max: number) => (
    <label className="block space-y-1">
      <span className={LABEL}>{label}</span>
      <Input type="number" min={min} max={max} value={b[k] as number} onChange={(e) => put({ [k]: Math.min(max, Math.max(min, Number(e.target.value) || 0)) } as Partial<FrameBox>)} />
    </label>
  );
  const tog = (k: "italic" | "upper", label: string) => (
    <Button type="button" size="sm" variant={b[k] ? "confirm" : "neutral"} onClick={() => put({ [k]: !b[k] })}>{label}</Button>
  );
  const names: Record<BoxKind, string> = {
    text: "Text box",
    logo: "Logo",
    meta: "Issue & date (filled in for each newsletter)",
    line: "Line",
    social: "Social icons (the ones switched on under Footer)",
    warnings: "The four required warnings (always printed)",
    legal: "Store name, why they get this, and the unsubscribe link (always printed)",
  };
  const hasText = b.kind === "text" || b.kind === "meta" || b.kind === "warnings" || b.kind === "legal";
  const fine = isFine(b.kind);
  const colour = (
    <label className="block space-y-1">
      <span className={LABEL}>Colour</span>
      <div className="flex flex-wrap items-center gap-2">
        <input type="color" value={b.color || "#ffffff"} onChange={(e) => put({ color: e.target.value })} className="h-9 w-12 cursor-pointer rounded border border-[var(--admin-border)] bg-transparent" aria-label="Colour" />
        <Button type="button" size="sm" variant={b.color ? "neutral" : "confirm"} onClick={() => put({ color: "" })} title="White on the dark look, ink on the light look">Auto</Button>
        <BrandSwatches colors={brandColors} value={b.color} onPick={(hex) => put({ color: hex })} />
      </div>
    </label>
  );
  return (
    <fieldset disabled={disabled} className="space-y-3 rounded-[var(--admin-radius-md)] border border-[var(--admin-accent)] p-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-semibold text-[var(--admin-text)]">{names[b.kind]}</p>
        <span className="ml-auto" />
        <Button type="button" size="sm" variant="neutral" onClick={() => put({ x: Math.round((HEADER_W - b.w) / 2) })}>Centre it</Button>
        <Button type="button" size="sm" variant="neutral" onClick={() => put({ x: 0, w: HEADER_W })}>Full width</Button>
        {b.kind === "text" || b.kind === "line" ? <Button type="button" size="sm" variant="neutral" onClick={copy}>Duplicate</Button> : null}
        {fine ? null : <Button type="button" size="sm" variant="danger" onClick={remove}>Delete</Button>}
      </div>
      {b.kind === "text" ? (
        <label className="block space-y-1">
          <span className={LABEL}>Words ({b.text.length}/{BOX_TEXT_MAX}; Enter = new line; **two stars** around words make just those words heavy)</span>
          <Textarea rows={2} maxLength={BOX_TEXT_MAX} value={b.text} onChange={(e) => put({ text: e.target.value })} />
        </label>
      ) : null}
      {hasText ? (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block space-y-1">
              <span className={LABEL}>Font</span>
              <FrameFontSelect value={b.font} onChange={(v) => put({ font: v })} />
            </label>
            <label className="block space-y-1">
              <span className={LABEL}>Thickness (weight)</span>
              <Select value={String(b.weight)} onChange={(e) => put({ weight: Number(e.target.value) })}>
                {FRAME_WEIGHTS.map((w) => (
                  <option key={w.w} value={w.w}>{w.label} ({w.w})</option>
                ))}
              </Select>
            </label>
            {fine ? num("size", "Size (11-16 px)", 11, 16) : num("size", `Size (8-${FRAME_TEXT_PX_MAX} px)`, 8, FRAME_TEXT_PX_MAX)}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {colour}
            <label className="block space-y-1">
              <span className={LABEL}>Extra thickness ({["off", "a little", "more", "most"][b.heavy]})</span>
              <input type="range" min={0} max={3} value={b.heavy} onChange={(e) => put({ heavy: Number(e.target.value) })} className="w-full accent-[var(--admin-accent)]" title="Makes any font look thicker, even ones with only one weight" />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant={b.weight >= 700 ? "confirm" : "neutral"} onClick={() => put({ weight: b.weight >= 700 ? 400 : 700 })}>Bold</Button>
            <Button type="button" size="sm" variant={b.weight >= 900 ? "confirm" : "neutral"} onClick={() => put({ weight: 900, heavy: Math.max(b.heavy, 1) })}>Heaviest</Button>
            {tog("italic", "Italic")}
            {tog("upper", "CAPITALS")}
            <span className="mx-1 h-5 border-l border-[var(--admin-border)]" />
            {(fine ? (["left", "center"] as const) : (["left", "center", "right"] as const)).map((a) => (
              <Button key={a} type="button" size="sm" variant={b.align === a ? "confirm" : "neutral"} onClick={() => put({ align: a })}>{a === "center" ? "Centre" : a[0].toUpperCase() + a.slice(1)}</Button>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className={LABEL}>Space between lines ({(b.lineHeight / 100).toFixed(2)})</span>
              <input type="range" min={80} max={300} step={5} value={b.lineHeight} onChange={(e) => put({ lineHeight: Number(e.target.value) })} className="w-full accent-[var(--admin-accent)]" />
            </label>
            <label className="block space-y-1">
              <span className={LABEL}>Space between letters ({b.letterSpacing} px)</span>
              <input type="range" min={0} max={20} value={b.letterSpacing} onChange={(e) => put({ letterSpacing: Number(e.target.value) })} className="w-full accent-[var(--admin-accent)]" />
            </label>
          </div>
          <BoxLookFields b={b} put={put} brandColors={brandColors} />
        </>
      ) : b.kind === "line" ? (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className={LABEL}>Thickness ({b.h} px)</span>
              <input type="range" min={1} max={LINE_MAX} value={b.h} onChange={(e) => put({ h: Number(e.target.value) })} className="w-full accent-[var(--admin-accent)]" />
            </label>
            <label className="block space-y-1">
              <span className={LABEL}>Style</span>
              <div className="flex gap-2">
                {(["solid", "dashed", "dotted"] as const).map((s) => (
                  <Button key={s} type="button" size="sm" variant={b.lineStyle === s ? "confirm" : "neutral"} onClick={() => put({ lineStyle: s })}>{s[0].toUpperCase() + s.slice(1)}</Button>
                ))}
              </div>
            </label>
          </div>
          {colour}
        </div>
      ) : b.kind === "social" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {num("size", "Icon size (16-48 px)", 16, 48)}
          <div className="flex flex-wrap items-end gap-2">
            {(["left", "center", "right"] as const).map((a) => (
              <Button key={a} type="button" size="sm" variant={b.align === a ? "confirm" : "neutral"} onClick={() => put({ align: a })}>{a === "center" ? "Centre" : a[0].toUpperCase() + a.slice(1)}</Button>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {(["left", "center"] as const).map((a) => (
            <Button key={a} type="button" size="sm" variant={b.align === a ? "confirm" : "neutral"} onClick={() => put({ align: a })}>{a === "center" ? "Centre in box" : "Left in box"}</Button>
          ))}
          <span className="text-xs text-[var(--admin-text-faint)]">Pick the logo itself (wordmark or your own) in Logo above. Its height follows its width.</span>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-4">
        {num("x", "Left (px)", 0, HEADER_W - b.w)}
        {num("y", "Top (px)", 0, maxH - b.h)}
        {num("w", "Width (px)", b.kind === "line" ? 10 : 20, HEADER_W)}
        {b.kind === "line" ? null : num("h", "Height (px)", 6, maxH)}
      </div>
      {b.kind === "text" || b.kind === "logo" ? (
        <label className="block space-y-1">
          <span className={LABEL}>Link when tapped (optional, https)</span>
          <Input value={b.href} onChange={(e) => put({ href: e.target.value })} placeholder="https://www.greenwaymarijuana.com/menu" />
        </label>
      ) : null}
    </fieldset>
  );
}

/** D299: tint behind the words, a border/outline (rounded or pill) and an outline round the letters. */
function BoxLookFields({ b, put, brandColors }: { b: FrameBox; put: (p: Partial<FrameBox>) => void; brandColors: BrandSwatch[] }) {
  const pick = (label: string, value: string, fallback: string, onPick: (hex: string) => void, autoTitle: string) => (
    <label className="block space-y-1">
      <span className={LABEL}>{label}</span>
      <div className="flex flex-wrap items-center gap-2">
        <input type="color" value={value || fallback} onChange={(e) => onPick(e.target.value)} className="h-9 w-12 cursor-pointer rounded border border-[var(--admin-border)] bg-transparent" aria-label={label} />
        <Button type="button" size="sm" variant={value ? "neutral" : "confirm"} onClick={() => onPick("")} title={autoTitle}>Auto</Button>
        <BrandSwatches colors={brandColors} value={value} onPick={onPick} />
      </div>
    </label>
  );
  const corner = b.radius >= PILL_RADIUS ? "pill" : b.radius > 0 ? "round" : "square";
  return (
    <div className="space-y-3 rounded-[var(--admin-radius-sm)] border border-[var(--admin-border)] p-3" data-testid="frame-box-look">
      <p className="text-xs font-semibold text-[var(--admin-text)]">Tint and outline (helps the words stand out)</p>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-[var(--admin-text-faint)]">Quick looks:</span>
        <Button type="button" size="sm" variant="neutral" onClick={() => put({ fill: "#000000", fillPct: 35, pad: Math.max(b.pad, 6), radius: b.radius || 6 })}>Faint dark tint</Button>
        <Button type="button" size="sm" variant="neutral" onClick={() => put({ border: Math.max(b.border, 1), radius: PILL_RADIUS, pad: Math.max(b.pad, 4) })}>Pill outline</Button>
        <Button type="button" size="sm" variant="neutral" onClick={() => put({ stroke: Math.max(b.stroke, 1), strokeColor: b.strokeColor || "#000000" })}>Dark outline on letters</Button>
        <Button type="button" size="sm" variant="neutral" onClick={() => put({ fill: "", border: 0, radius: 0, pad: 0, stroke: 0 })}>Clear</Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {pick("Tint colour", b.fill, "#000000", (hex) => put({ fill: hex || "" }), "No tint")}
        <label className="block space-y-1">
          <span className={LABEL}>Tint strength ({b.fill ? `${b.fillPct}%` : "off"})</span>
          <input type="range" min={0} max={100} step={5} value={b.fillPct} disabled={!b.fill} onChange={(e) => put({ fillPct: Number(e.target.value) })} className="w-full accent-[var(--admin-accent)] disabled:opacity-40" />
        </label>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block space-y-1">
          <span className={LABEL}>Outline thickness ({b.border ? `${b.border} px` : "off"})</span>
          <input type="range" min={0} max={BOX_BORDER_MAX} value={b.border} onChange={(e) => put({ border: Number(e.target.value) })} className="w-full accent-[var(--admin-accent)]" />
        </label>
        <label className="block space-y-1">
          <span className={LABEL}>Outline style</span>
          <Select value={b.borderStyle} onChange={(e) => put({ borderStyle: e.target.value as FrameBox["borderStyle"] })}>
            {BOX_BORDER_STYLES.map((st) => (
              <option key={st} value={st}>{st[0].toUpperCase() + st.slice(1)}</option>
            ))}
          </Select>
        </label>
        <label className="block space-y-1">
          <span className={LABEL}>Space inside ({b.pad} px)</span>
          <input type="range" min={0} max={BOX_PAD_MAX} value={b.pad} onChange={(e) => put({ pad: Number(e.target.value) })} className="w-full accent-[var(--admin-accent)]" />
        </label>
      </div>
      {b.border ? pick("Outline colour", b.borderColor, b.color || "#ffffff", (hex) => put({ borderColor: hex }), "Same as the words") : null}
      <div className="flex flex-wrap items-center gap-2">
        <span className={LABEL}>Corners</span>
        <Button type="button" size="sm" variant={corner === "square" ? "confirm" : "neutral"} onClick={() => put({ radius: 0 })}>Square</Button>
        <Button type="button" size="sm" variant={corner === "round" ? "confirm" : "neutral"} onClick={() => put({ radius: 8 })}>Rounded</Button>
        <Button type="button" size="sm" variant={corner === "pill" ? "confirm" : "neutral"} onClick={() => put({ radius: PILL_RADIUS })}>Pill</Button>
        {corner === "round" ? <input type="range" min={1} max={40} value={b.radius} onChange={(e) => put({ radius: Number(e.target.value) })} className="w-32 accent-[var(--admin-accent)]" aria-label="Corner roundness" /> : null}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1">
          <span className={LABEL}>Outline round the letters ({["off", "thin", "medium", "thick"][b.stroke]})</span>
          <input type="range" min={0} max={3} value={b.stroke} onChange={(e) => put({ stroke: Number(e.target.value) })} className="w-full accent-[var(--admin-accent)]" />
        </label>
        {b.stroke ? pick("Letter outline colour", b.strokeColor, "#000000", (hex) => put({ strokeColor: hex }), "Black") : null}
      </div>
      <p className="text-xs text-[var(--admin-text-faint)]">Make the box a little bigger than the words so the tint and outline have room. Rounded corners show square in Outlook for Windows.</p>
    </div>
  );
}
