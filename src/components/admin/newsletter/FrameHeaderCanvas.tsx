"use client";

/**
 * FrameHeaderCanvas: D297. The "My design" header: a 600 px wide canvas
 * (the real email width, shown bigger when there is room) with text boxes,
 * the logo and the issue line. Drag a box to move it, drag its corner to
 * resize it, and style it in the panel underneath.
 */
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from "react";
import { Button, Input, Select, Textarea } from "@/components/admin/ui";
import {
  BOX_MAX,
  BOX_TEXT_MAX,
  FRAME_FONTS,
  FRAME_TEXT_PX_MAX,
  HEADER_H_MAX,
  HEADER_H_MIN,
  HEADER_W,
  newBox,
  type BrandFrame,
  type FrameFont,
  type HeaderBox,
} from "@/lib/cms/newsletter-frame-core";

const LABEL = "block text-[0.68rem] font-black uppercase tracking-[0.12em] text-[var(--admin-text-faint)]";
type Look = { card: string; text: string; muted: string };

function boxStyle(b: HeaderBox, look: Look): CSSProperties {
  return {
    margin: 0,
    fontFamily: FRAME_FONTS[b.font].stack,
    fontSize: b.size,
    lineHeight: b.lineHeight / 100,
    color: b.color || (b.kind === "meta" ? look.muted : look.text),
    fontWeight: b.bold ? 700 : 400,
    fontStyle: b.italic ? "italic" : "normal",
    textAlign: b.align,
    letterSpacing: b.letterSpacing,
    textTransform: b.upper ? "uppercase" : "none",
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
  };
}

/** Boxes that share height on the canvas sit side by side in the email; warn if they also overlap sideways. */
export function overlapping(boxes: HeaderBox[]): boolean {
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) return true;
    }
  return false;
}

/** The next free "b<n>" id. */
function freshId(boxes: HeaderBox[]): string {
  const used = new Set(boxes.map((b) => b.id));
  let n = boxes.length + 1;
  while (used.has(`b${n}`)) n++;
  return `b${n}`;
}

export function FrameHeaderCanvas({
  frame,
  set,
  look,
  logoSrc,
  meta,
  disabled,
}: {
  frame: BrandFrame;
  set: (patch: Partial<BrandFrame>) => void;
  look: Look;
  logoSrc: string;
  meta: string;
  disabled: boolean;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [sel, setSel] = useState<string | null>(frame.boxes[0]?.id ?? null);
  const drag = useRef<{ id: string; mode: "move" | "size"; sx: number; sy: number; b: HeaderBox } | null>(null);
  const hl = frame.header;
  const boxes = frame.boxes;
  const H = hl.height;
  const cur = boxes.find((b) => b.id === sel) ?? null;

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(Math.min(1.6, Math.max(0.4, (el.clientWidth - 2) / HEADER_W))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const put = (id: string, patch: Partial<HeaderBox>) => set({ boxes: boxes.map((b) => (b.id === id ? fit({ ...b, ...patch }) : b)) });
  const fit = (b: HeaderBox): HeaderBox => {
    const w = Math.round(Math.min(HEADER_W, Math.max(20, b.w)));
    const h = Math.round(Math.min(HEADER_H_MAX, Math.max(10, b.h)));
    return { ...b, w, h, x: Math.round(Math.min(HEADER_W - w, Math.max(0, b.x))), y: Math.round(Math.min(HEADER_H_MAX - h, Math.max(0, b.y))) };
  };
  const add = (kind: HeaderBox["kind"]) => {
    if (boxes.length >= BOX_MAX) return;
    const id = freshId(boxes);
    const bottom = boxes.reduce((m, b) => Math.max(m, b.y + b.h), 0);
    const nb = newBox(kind, id, { y: Math.min(bottom + 8, Math.max(0, H - 40)) });
    set({ boxes: [...boxes, nb], header: { ...hl, height: Math.max(H, nb.y + nb.h + 10) } });
    setSel(id);
  };
  const remove = (id: string) => {
    set({ boxes: boxes.filter((b) => b.id !== id) });
    setSel(null);
  };
  const copy = (b: HeaderBox) => {
    if (boxes.length >= BOX_MAX) return;
    const id = freshId(boxes);
    set({ boxes: [...boxes, fit({ ...b, id, y: b.y + b.h + 6 })] });
    setSel(id);
  };

  const down = (e: RPointerEvent, b: HeaderBox, mode: "move" | "size") => {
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
    } else put(d.id, { w: d.b.w + dx, h: d.b.h + dy });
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
    background: hl.color || look.card,
    backgroundImage: hl.image ? `url("${hl.image}")` : undefined,
    backgroundSize: "cover",
    backgroundPosition: "center",
    transform: `scale(${scale})`,
    transformOrigin: "top left",
  };

  return (
    <div className="space-y-3" data-testid="frame-header-canvas">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="confirm" onClick={() => add("text")} disabled={disabled || boxes.length >= BOX_MAX}>+ Text box</Button>
        <Button type="button" size="sm" variant="neutral" onClick={() => add("logo")} disabled={disabled || boxes.length >= BOX_MAX || boxes.some((b) => b.kind === "logo")}>+ Logo</Button>
        <Button type="button" size="sm" variant="neutral" onClick={() => add("meta")} disabled={disabled || boxes.length >= BOX_MAX || boxes.some((b) => b.kind === "meta")}>+ Issue &amp; date</Button>
        <span className="text-xs text-[var(--admin-text-faint)]">Drag to move, drag the corner to resize. Arrow keys nudge (Shift = 10 px).</span>
      </div>

      <div ref={wrap} className="overflow-hidden rounded-[var(--admin-radius-md)] border border-[var(--admin-border)] bg-[repeating-conic-gradient(#222_0_25%,#2a2a2a_0_50%)] bg-[length:16px_16px]" style={{ height: H * scale + 2 }}>
        <div tabIndex={0} onKeyDown={nudge} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerDown={() => setSel(null)} className="relative outline-none" style={bgStyle}>
          {hl.image && hl.tintPct > 0 ? <div className="pointer-events-none absolute inset-0" style={{ background: hl.tint, opacity: hl.tintPct / 100 }} /> : null}
          <div className="pointer-events-none absolute inset-y-0 left-1/2 border-l border-dashed border-white/10" />
          {boxes.map((b) => {
            const on = b.id === sel;
            return (
              <div
                key={b.id}
                onPointerDown={(e) => down(e, b, "move")}
                className={`absolute select-none ${disabled ? "" : "cursor-move"} ${on ? "outline outline-2 outline-[var(--admin-accent)]" : "outline-dashed outline-1 outline-white/25 hover:outline-white/60"}`}
                style={{ left: b.x, top: b.y, width: b.w, height: b.h }}
              >
                {b.kind === "logo" ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  logoSrc ? <img src={logoSrc} alt="" draggable={false} style={{ display: "block", width: "100%", maxWidth: b.w, height: "auto", margin: b.align === "left" ? 0 : "0 auto" }} /> : <p style={boxStyle(b, look)}>Logo</p>
                ) : (
                  <p style={boxStyle(b, look)}>{b.kind === "meta" ? meta || "Issue 1 · Sunday, June 7, 2026" : b.text || " "}</p>
                )}
                {on && !disabled ? (
                  <span onPointerDown={(e) => down(e, b, "size")} className="absolute -bottom-1.5 -right-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-sm border-2 border-black bg-[var(--admin-accent)]" title="Drag to resize" />
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
      {overlapping(boxes) ? <p className="text-xs text-[var(--admin-orange)]">Two boxes overlap. Email apps cannot stack words on top of each other, so overlapping boxes are placed side by side in the email. Check the preview.</p> : null}
      <p className="text-xs text-[var(--admin-text-faint)]">Text stays real text (readable with pictures off). Text over {FRAME_TEXT_PX_MAX} px is not allowed, so the required warnings stay at least 10% of the biggest words.</p>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1">
          <span className={LABEL}>Header height ({HEADER_H_MIN}-{HEADER_H_MAX} px)</span>
          <Input type="number" min={HEADER_H_MIN} max={HEADER_H_MAX} value={H} onChange={(e) => set({ header: { ...hl, height: Number(e.target.value) || HEADER_H_MIN } })} />
        </label>
        <div className="flex items-end">
          <Button type="button" size="sm" variant="neutral" disabled={disabled || !boxes.length} onClick={() => set({ header: { ...hl, height: Math.min(HEADER_H_MAX, Math.max(HEADER_H_MIN, boxes.reduce((m, b) => Math.max(m, b.y + b.h), 0) + 12)) } })}>Fit height to the boxes</Button>
        </div>
      </div>

      {cur ? <BoxPanel b={cur} put={(p) => put(cur.id, p)} remove={() => remove(cur.id)} copy={() => copy(cur)} disabled={disabled} /> : <p className="text-xs text-[var(--admin-text-faint)]">Click a box to change its words, font, size and colour.</p>}
    </div>
  );
}

function BoxPanel({ b, put, remove, copy, disabled }: { b: HeaderBox; put: (p: Partial<HeaderBox>) => void; remove: () => void; copy: () => void; disabled: boolean }) {
  const num = (k: keyof HeaderBox, label: string, min: number, max: number) => (
    <label className="block space-y-1">
      <span className={LABEL}>{label}</span>
      <Input type="number" min={min} max={max} value={b[k] as number} onChange={(e) => put({ [k]: Math.min(max, Math.max(min, Number(e.target.value) || 0)) } as Partial<HeaderBox>)} />
    </label>
  );
  const tog = (k: "bold" | "italic" | "upper", label: string) => (
    <Button type="button" size="sm" variant={b[k] ? "confirm" : "neutral"} onClick={() => put({ [k]: !b[k] })}>{label}</Button>
  );
  const kindName = b.kind === "logo" ? "Logo" : b.kind === "meta" ? "Issue & date (filled in for each newsletter)" : "Text box";
  return (
    <fieldset disabled={disabled} className="space-y-3 rounded-[var(--admin-radius-md)] border border-[var(--admin-accent)] p-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-semibold text-[var(--admin-text)]">{kindName}</p>
        <span className="ml-auto" />
        <Button type="button" size="sm" variant="neutral" onClick={() => put({ x: Math.round((HEADER_W - b.w) / 2) })}>Centre it</Button>
        <Button type="button" size="sm" variant="neutral" onClick={() => put({ x: 0, w: HEADER_W })}>Full width</Button>
        {b.kind === "text" ? <Button type="button" size="sm" variant="neutral" onClick={copy}>Duplicate</Button> : null}
        <Button type="button" size="sm" variant="danger" onClick={remove}>Delete</Button>
      </div>
      {b.kind === "text" ? (
        <label className="block space-y-1">
          <span className={LABEL}>Words ({b.text.length}/{BOX_TEXT_MAX}; Enter = new line)</span>
          <Textarea rows={2} maxLength={BOX_TEXT_MAX} value={b.text} onChange={(e) => put({ text: e.target.value })} />
        </label>
      ) : null}
      {b.kind !== "logo" ? (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block space-y-1">
              <span className={LABEL}>Font</span>
              <Select value={b.font} onChange={(e) => put({ font: e.target.value as FrameFont })}>
                {(Object.keys(FRAME_FONTS) as FrameFont[]).map((k) => (
                  <option key={k} value={k}>{FRAME_FONTS[k].label}</option>
                ))}
              </Select>
            </label>
            {num("size", `Size (8-${FRAME_TEXT_PX_MAX} px)`, 8, FRAME_TEXT_PX_MAX)}
            <label className="block space-y-1">
              <span className={LABEL}>Colour</span>
              <div className="flex items-center gap-2">
                <input type="color" value={b.color || "#ffffff"} onChange={(e) => put({ color: e.target.value })} className="h-9 w-12 cursor-pointer rounded border border-[var(--admin-border)] bg-transparent" aria-label="Text colour" />
                <Button type="button" size="sm" variant={b.color ? "neutral" : "confirm"} onClick={() => put({ color: "" })} title="White on the dark look, ink on the light look">Auto</Button>
              </div>
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {tog("bold", "Bold")}
            {tog("italic", "Italic")}
            {tog("upper", "CAPITALS")}
            <span className="mx-1 h-5 border-l border-[var(--admin-border)]" />
            {(["left", "center", "right"] as const).map((a) => (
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
        </>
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
        {num("y", "Top (px)", 0, HEADER_H_MAX - b.h)}
        {num("w", "Width (px)", 20, HEADER_W)}
        {num("h", "Height (px)", 10, HEADER_H_MAX)}
      </div>
      <label className="block space-y-1">
        <span className={LABEL}>Link when tapped (optional, https)</span>
        <Input value={b.href} onChange={(e) => put({ href: e.target.value })} placeholder="https://www.greenwaymarijuana.com/menu" />
      </label>
    </fieldset>
  );
}
