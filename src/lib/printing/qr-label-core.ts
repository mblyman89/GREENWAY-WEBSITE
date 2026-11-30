/**
 * D290 - QR Label Studio design documents (pure). A free-form label: QR codes
 * (qr-art-core), text you can rotate to any angle or bend on an arc, pictures
 * / logos, shapes and Code 128, placed in inches on a real Brother roll.
 *
 * One renderer makes the SVG for the editor preview, the browser dialog and
 * the Brother raster (via brother-rasterize-client), so what you see is what
 * prints. Coordinates are inches from the top-left of the label as designed;
 * "landscape" designs read along continuous tape and are turned 90 deg on print.
 *
 * Batch printing: serial numbers ({n}), pasted rows ({data}, {col1}..{col5})
 * and {date} fill in text, QR content and barcodes, one label per value.
 */
import { buildQrArt, qrArtChecks, qrArtMarkup, sanitizeQrArt, safeDataImage, DEFAULT_QR_ART, type QrArt, type QrArtWarn } from "./qr-art-core";
import { code128Svg } from "./code128-core";
import { textWidthIn } from "./label-layout-core";
import { LABEL_STOCK, printableArea, stockById, continuousStock, CONTINUOUS_DEFAULT_IN, type LabelStock } from "./label-stock-core";

export const DESIGN_DPI = 300;
export const MAX_ELEMENTS = 40;
export const MAX_BATCH_LABELS = 200;
export const MAX_ROWS_CHARS = 20_000;
export const MAX_DESIGN_CHARS = 1_800_000;

export type FontId = "sans" | "sansBlack" | "condensed" | "serif" | "slab" | "mono" | "rounded";
export const FONTS: { id: FontId; label: string; stack: string; widthK: number }[] = [
  { id: "sans", label: "Clean sans (Arial)", stack: "Arial, Helvetica, sans-serif", widthK: 1 },
  { id: "sansBlack", label: "Heavy (Arial Black)", stack: "'Arial Black', 'Helvetica Neue', Arial, sans-serif", widthK: 1.24 },
  { id: "condensed", label: "Condensed (Impact)", stack: "Impact, 'Arial Narrow', 'Helvetica Neue Condensed', sans-serif", widthK: 0.84 },
  { id: "serif", label: "Classic serif (Georgia)", stack: "Georgia, 'Times New Roman', serif", widthK: 1.04 },
  { id: "slab", label: "Slab (Rockwell)", stack: "Rockwell, 'Courier New', serif", widthK: 1.06 },
  { id: "mono", label: "Typewriter (Courier)", stack: "'Courier New', Courier, monospace", widthK: 1.16 },
  { id: "rounded", label: "Friendly (Trebuchet)", stack: "'Trebuchet MS', Verdana, sans-serif", widthK: 1.02 },
];

type Box = { id: string; x: number; y: number; w: number; h: number; rot: number; locked?: boolean; hidden?: boolean };
export type QrElement = Box & { type: "qr"; art: QrArt };
export type TextElement = Box & {
  type: "text";
  text: string;
  font: FontId;
  sizePt: number;
  bold: boolean;
  italic: boolean;
  align: "left" | "center" | "right";
  valign: "top" | "middle" | "bottom";
  /** Letter spacing, 1/100 em (-10..60). */
  spacing: number;
  /** Line height, % of the font size (80-200). */
  lineHeight: number;
  /** Shrink (never grow past sizePt) so it always fits the box. */
  fit: boolean;
  /** White text on a black box. */
  invert: boolean;
  /** Bend along an arc: degrees of arc, + smiles, - frowns (-300..300). 0 = straight. */
  curve: number;
  upper: boolean;
};
export type ImageElement = Box & { type: "image"; src: string | null; tone: number };
export type ShapeElement = Box & { type: "shape"; shape: "rect" | "ellipse" | "line"; fill: boolean; strokePt: number; radius: number };
export type BarcodeElement = Box & { type: "code128"; value: string; showText: boolean };
export type DesignElement = QrElement | TextElement | ImageElement | ShapeElement | BarcodeElement;

export type BatchMode = "none" | "serial" | "rows";
export type QrLabelDesign = {
  v: 1;
  name: string;
  stockId: string;
  /** Continuous tape: label length in inches. */
  lengthIn: number;
  /** Design reads along the tape (turned 90 deg when printed). */
  landscape: boolean;
  elements: DesignElement[];
  batch: { mode: BatchMode; start: number; step: number; count: number; pad: number; rows: string };
  copies: number;
  /** Greys print as a fine halftone (for photos / light logos) instead of a hard cut-off. */
  halftone: boolean;
  /** Editor snap grid, inches (0 = off). */
  grid: number;
};

const num = (v: unknown, lo: number, hi: number, d: number, dp = 3) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return d;
  const k = 10 ** dp;
  return Math.round(Math.max(lo, Math.min(hi, n)) * k) / k;
};
const str = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : "");
const ID_RE = /^[A-Za-z0-9_-]{1,24}$/;
let seq = 0;
export function newElId(): string {
  seq = (seq + 1) % 1e6;
  return `e${Date.now().toString(36).slice(-5)}${seq.toString(36)}`;
}

function sanitizeBox(r: Record<string, unknown>, W: number, H: number): Box {
  const w = num(r.w, 0.05, 20, 1);
  const h = num(r.h, 0.02, 20, 0.5);
  return {
    id: typeof r.id === "string" && ID_RE.test(r.id) ? r.id : newElId(),
    x: num(r.x, -W, 2 * W, 0),
    y: num(r.y, -H, 2 * H, 0),
    w,
    h,
    rot: ((Math.round(Number(r.rot) || 0) % 360) + 360) % 360,
    ...(r.locked === true ? { locked: true } : {}),
    ...(r.hidden === true ? { hidden: true } : {}),
  };
}

export function sanitizeElement(raw: unknown, W = 12, H = 12): DesignElement | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const b = sanitizeBox(r, W, H);
  switch (r.type) {
    case "qr":
      return { ...b, h: b.w, type: "qr", art: sanitizeQrArt(r.art) };
    case "text":
      return {
        ...b,
        type: "text",
        text: str(r.text, 400),
        font: FONTS.find((f) => f.id === r.font)?.id ?? "sans",
        sizePt: num(r.sizePt, 3, 200, 12, 1),
        bold: r.bold === true,
        italic: r.italic === true,
        align: r.align === "left" || r.align === "right" ? r.align : "center",
        valign: r.valign === "top" || r.valign === "bottom" ? r.valign : "middle",
        spacing: num(r.spacing, -10, 60, 0, 0),
        lineHeight: num(r.lineHeight, 80, 200, 115, 0),
        fit: r.fit !== false,
        invert: r.invert === true,
        curve: num(r.curve, -300, 300, 0, 0),
        upper: r.upper === true,
      };
    case "image":
      return { ...b, type: "image", src: safeDataImage(r.src), tone: num(r.tone, 5, 100, 100, 0) };
    case "shape":
      return {
        ...b,
        type: "shape",
        shape: r.shape === "ellipse" || r.shape === "line" ? r.shape : "rect",
        fill: r.fill === true,
        strokePt: num(r.strokePt, 0, 20, 1.5, 1),
        radius: num(r.radius, 0, 2, 0),
      };
    case "code128":
      return { ...b, type: "code128", value: str(r.value, 80), showText: r.showText !== false };
    default:
      return null;
  }
}

export const DEFAULT_STOCK_ID = "dk-2205";

export function designStock(d: Pick<QrLabelDesign, "stockId" | "lengthIn">): LabelStock {
  const s = stockById(d.stockId) ?? stockById(DEFAULT_STOCK_ID)!;
  return s.form === "continuous" ? continuousStock(s, d.lengthIn) : s;
}

/** Design space (as edited): width x height in inches. */
export function designSize(d: Pick<QrLabelDesign, "stockId" | "lengthIn" | "landscape">): { W: number; H: number } {
  const s = designStock(d);
  return d.landscape ? { W: s.feedIn, H: s.acrossIn } : { W: s.acrossIn, H: s.feedIn };
}

/** Printable area in design space (inches). */
export function safeArea(d: Pick<QrLabelDesign, "stockId" | "lengthIn" | "landscape">): { x: number; y: number; w: number; h: number } {
  const s = designStock(d);
  const a = printableArea(s, DESIGN_DPI);
  const across = { off: (s.acrossIn - a.widthIn) / 2, len: a.widthIn };
  const along = { off: (s.feedIn - a.heightIn) / 2, len: a.heightIn };
  return d.landscape ? { x: along.off, y: across.off, w: along.len, h: across.len } : { x: across.off, y: along.off, w: across.len, h: along.len };
}

export function sanitizeDesign(raw: unknown): QrLabelDesign {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const stock = typeof r.stockId === "string" && LABEL_STOCK.some((s) => s.id === r.stockId) ? r.stockId : DEFAULT_STOCK_ID;
  const lengthIn = num(r.lengthIn, 1, 12, CONTINUOUS_DEFAULT_IN * 2, 2);
  const landscape = r.landscape === true;
  const { W, H } = designSize({ stockId: stock, lengthIn, landscape });
  const els = Array.isArray(r.elements) ? r.elements : [];
  const elements = els.slice(0, MAX_ELEMENTS).map((e) => sanitizeElement(e, W, H)).filter((e): e is DesignElement => !!e);
  const seen = new Set<string>();
  for (const e of elements) {
    if (seen.has(e.id)) e.id = newElId();
    seen.add(e.id);
  }
  const bt = (r.batch && typeof r.batch === "object" ? r.batch : {}) as Record<string, unknown>;
  return {
    v: 1,
    name: str(r.name, 80).trim() || "Untitled QR label",
    stockId: stock,
    lengthIn,
    landscape,
    elements,
    batch: {
      mode: bt.mode === "serial" || bt.mode === "rows" ? bt.mode : "none",
      start: num(bt.start, 0, 99_999_999, 1, 0),
      step: num(bt.step, 1, 1000, 1, 0),
      count: num(bt.count, 1, MAX_BATCH_LABELS, 10, 0),
      pad: num(bt.pad, 0, 10, 3, 0),
      rows: str(bt.rows, MAX_ROWS_CHARS),
    },
    copies: num(r.copies, 1, 500, 1, 0),
    halftone: r.halftone === true,
    grid: num(r.grid, 0, 0.5, 0.0625, 4),
  };
}

// ── Batch ───────────────────────────────────────────────────────────────────

export type LabelTokens = { n: string; data: string; date: string };
export function todayText(now = new Date()): string {
  return `${now.getMonth() + 1}/${now.getDate()}/${now.getFullYear()}`;
}
/** One entry per DIFFERENT label (copies apply to each). */
export function expandBatch(d: QrLabelDesign, now = new Date()): { labels: LabelTokens[]; capped: boolean } {
  const date = todayText(now);
  const b = d.batch;
  const pad = (k: number) => String(k).padStart(b.pad, "0");
  if (b.mode === "serial") {
    const labels: LabelTokens[] = [];
    for (let i = 0; i < Math.min(b.count, MAX_BATCH_LABELS); i++) labels.push({ n: pad(b.start + i * b.step), data: "", date });
    return { labels, capped: b.count > MAX_BATCH_LABELS };
  }
  if (b.mode === "rows") {
    const rows = b.rows.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    const labels = rows.slice(0, MAX_BATCH_LABELS).map((data, i) => ({ n: pad(b.start + i * b.step), data, date }));
    return { labels: labels.length ? labels : [{ n: pad(b.start), data: "", date }], capped: rows.length > MAX_BATCH_LABELS };
  }
  return { labels: [{ n: pad(b.start), data: "", date }], capped: false };
}

export function fillText(t: string, k: LabelTokens): string {
  const cols = k.data.split(/\t|\|/).map((s) => s.trim());
  return t
    .replace(/\{n\}/g, k.n)
    .replace(/\{data\}/g, k.data)
    .replace(/\{col([1-5])\}/g, (_m, i: string) => cols[Number(i) - 1] ?? "")
    .replace(/\{date\}/g, k.date);
}

// ── Text fitting ────────────────────────────────────────────────────────────

const PT = 1 / 72;
export function fontOf(id: FontId) {
  return FONTS.find((f) => f.id === id) ?? FONTS[0];
}
export function measureIn(text: string, pt: number, el: Pick<TextElement, "font" | "bold" | "spacing">): number {
  const base = textWidthIn(text, pt, el.bold) * fontOf(el.font).widthK;
  return base + Math.max(0, text.length - 1) * (el.spacing / 100) * pt * PT;
}
/** Word-wrap to width; explicit newlines kept. */
export function wrapLines(text: string, widthIn: number, pt: number, el: Pick<TextElement, "font" | "bold" | "spacing">): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) {
      out.push("");
      continue;
    }
    let line = words[0];
    for (const w of words.slice(1)) {
      const t = `${line} ${w}`;
      if (measureIn(t, pt, el) <= widthIn) line = t;
      else {
        out.push(line);
        line = w;
      }
    }
    out.push(line);
  }
  return out;
}
/** The font size actually used and the lines it makes. */
export function fitText(el: TextElement, text: string): { pt: number; lines: string[] } {
  const t = el.upper ? text.toUpperCase() : text;
  if (el.curve !== 0) {
    const flat = t.replace(/\s*\n\s*/g, " ");
    let pt = el.sizePt;
    const arcLen = arcLength(el);
    if (el.fit) while (pt > 3 && measureIn(flat, pt, el) > arcLen) pt = Math.round((pt - 0.5) * 10) / 10;
    return { pt, lines: [flat] };
  }
  let pt = el.sizePt;
  const fits = (p: number) => {
    const lines = wrapLines(t, el.w, p, el);
    const tooWide = lines.some((l) => measureIn(l, p, el) > el.w + 1e-6);
    const tall = (lines.length - 1) * p * PT * (el.lineHeight / 100) + p * PT;
    return { ok: !tooWide && tall <= el.h + 1e-6, lines };
  };
  let r = fits(pt);
  if (el.fit) {
    while (!r.ok && pt > 3) {
      pt = Math.round((pt - 0.5) * 10) / 10;
      r = fits(pt);
    }
  }
  return { pt, lines: r.lines };
}
function arcLength(el: Pick<TextElement, "w" | "curve">): number {
  const a = (Math.abs(el.curve) * Math.PI) / 180;
  if (a < 1e-3) return el.w;
  const R = el.w / 2 / Math.sin(Math.min(a, Math.PI * 0.999) / 2);
  return a <= Math.PI ? R * a : R * a;
}

// ── Render ─────────────────────────────────────────────────────────────────

const U = 1000; // mils
const m = (n: number) => String(Math.round(n * U * 10) / 10);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function renderText(el: TextElement, k: LabelTokens, uid: string): string {
  const raw = fillText(el.text, k);
  if (!raw.trim()) return "";
  const { pt, lines } = fitText(el, raw);
  const font = fontOf(el.font);
  const fill = el.invert ? "#fff" : "#000";
  const attrs = `font-family="${esc(font.stack)}" font-size="${m(pt * PT)}" font-weight="${el.bold ? 700 : 400}"${el.italic ? ` font-style="italic"` : ""}${el.spacing ? ` letter-spacing="${m((el.spacing / 100) * pt * PT)}"` : ""} fill="${fill}"`;
  const bg = el.invert ? `<rect x="${m(el.x)}" y="${m(el.y)}" width="${m(el.w)}" height="${m(el.h)}" rx="${m(Math.min(el.h, el.w) * 0.12)}" fill="#000"/>` : "";
  if (el.curve !== 0) {
    const a = (Math.min(Math.abs(el.curve), 300) * Math.PI) / 180;
    const cx = el.x + el.w / 2;
    const R = a > Math.PI ? el.w / 2 : el.w / 2 / Math.sin(a / 2);
    const smile = el.curve > 0;
    // Arc's centre sits so the text baseline passes through the box's vertical middle at its peak.
    const midY = el.y + el.h / 2 + (smile ? -1 : 1) * (pt * PT * 0.35);
    const cy = smile ? midY - R : midY + R;
    const start = smile ? Math.PI / 2 + a / 2 : -Math.PI / 2 - a / 2;
    const end = smile ? Math.PI / 2 - a / 2 : -Math.PI / 2 + a / 2;
    const p0 = [cx + R * Math.cos(start), cy + R * Math.sin(start)];
    const p1 = [cx + R * Math.cos(end), cy + R * Math.sin(end)];
    const large = a > Math.PI ? 1 : 0;
    const sweep = smile ? 0 : 1;
    const pid = `${uid}-arc`;
    return `${bg}<path id="${pid}" d="M${m(p0[0])} ${m(p0[1])}A${m(R)} ${m(R)} 0 ${large} ${sweep} ${m(p1[0])} ${m(p1[1])}" fill="none"/><text ${attrs} text-anchor="middle"><textPath href="#${pid}" startOffset="50%">${esc(lines[0])}</textPath></text>`;
  }
  const lh = pt * PT * (el.lineHeight / 100);
  const block = (lines.length - 1) * lh + pt * PT;
  const top = el.valign === "top" ? el.y : el.valign === "bottom" ? el.y + el.h - block : el.y + (el.h - block) / 2;
  const x = el.align === "left" ? el.x : el.align === "right" ? el.x + el.w : el.x + el.w / 2;
  const anchor = el.align === "left" ? "start" : el.align === "right" ? "end" : "middle";
  const spans = lines.map((l, i) => `<tspan x="${m(x)}" y="${m(top + pt * PT * 0.8 + i * lh)}">${esc(l)}</tspan>`).join("");
  return `${bg}<text ${attrs} text-anchor="${anchor}">${spans}</text>`;
}

function renderEl(el: DesignElement, k: LabelTokens, opts: { print: boolean; uid: string }): string {
  if (el.hidden) return "";
  let body = "";
  switch (el.type) {
    case "qr": {
      const art = { ...el.art, content: { ...el.art.content } };
      const b = buildQrArt(art, k);
      if (!b.ok) {
        body = opts.print ? "" : `<rect x="${m(el.x)}" y="${m(el.y)}" width="${m(el.w)}" height="${m(el.w)}" fill="none" stroke="#dc2626" stroke-dasharray="40 30" stroke-width="10"/>`;
        break;
      }
      const mk = qrArtMarkup(b, art, { print: opts.print, id: opts.uid });
      body = `<svg x="${m(el.x)}" y="${m(el.y)}" width="${m(el.w)}" height="${m(el.w)}" viewBox="${mk.viewBox}" overflow="visible">${mk.body}</svg>`;
      break;
    }
    case "text":
      body = renderText(el, k, opts.uid);
      break;
    case "image":
      if (el.src) body = `<image href="${esc(el.src)}" x="${m(el.x)}" y="${m(el.y)}" width="${m(el.w)}" height="${m(el.h)}" preserveAspectRatio="xMidYMid meet"${el.tone < 100 ? ` opacity="${el.tone / 100}"` : ""}/>`;
      else if (!opts.print) body = `<rect x="${m(el.x)}" y="${m(el.y)}" width="${m(el.w)}" height="${m(el.h)}" fill="#f3f4f6" stroke="#9ca3af" stroke-dasharray="30 20" stroke-width="6"/>`;
      break;
    case "shape": {
      const sw = (el.strokePt * PT);
      const paint = el.fill ? `fill="#000"` : `fill="none" stroke="#000" stroke-width="${m(sw)}"`;
      if (el.shape === "line") body = `<line x1="${m(el.x)}" y1="${m(el.y + el.h / 2)}" x2="${m(el.x + el.w)}" y2="${m(el.y + el.h / 2)}" stroke="#000" stroke-width="${m(Math.max(sw, 0.004))}" stroke-linecap="round"/>`;
      else if (el.shape === "ellipse") body = `<ellipse cx="${m(el.x + el.w / 2)}" cy="${m(el.y + el.h / 2)}" rx="${m(Math.max(0.001, el.w / 2 - (el.fill ? 0 : sw / 2)))}" ry="${m(Math.max(0.001, el.h / 2 - (el.fill ? 0 : sw / 2)))}" ${paint}/>`;
      else {
        const i = el.fill ? 0 : sw / 2;
        body = `<rect x="${m(el.x + i)}" y="${m(el.y + i)}" width="${m(Math.max(0.001, el.w - 2 * i))}" height="${m(Math.max(0.001, el.h - 2 * i))}" rx="${m(el.radius)}" ${paint}/>`;
      }
      break;
    }
    case "code128": {
      const v = fillText(el.value, k);
      const textH = el.showText ? Math.min(0.14, el.h * 0.25) : 0;
      const c = v ? code128Svg(v, { moduleWidth: 1, height: 100, quietModules: 10 }) : null;
      if (c?.ok) {
        const inner = c.svg.replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "").replace(/<rect[^>]*fill="#fff"[^>]*\/>/, "");
        body = `<svg x="${m(el.x)}" y="${m(el.y)}" width="${m(el.w)}" height="${m(el.h - textH)}" viewBox="0 0 ${c.widthModules} 100" preserveAspectRatio="none">${inner}</svg>`;
        if (textH) body += `<text x="${m(el.x + el.w / 2)}" y="${m(el.y + el.h - textH * 0.12)}" font-family="'Courier New', monospace" font-size="${m(textH * 0.95)}" text-anchor="middle" fill="#000">${esc(v)}</text>`;
      } else if (!opts.print) body = `<rect x="${m(el.x)}" y="${m(el.y)}" width="${m(el.w)}" height="${m(el.h)}" fill="none" stroke="#dc2626" stroke-dasharray="40 30" stroke-width="8"/>`;
      break;
    }
  }
  if (!body) return "";
  if (!el.rot) return body;
  return `<g transform="rotate(${el.rot} ${m(el.x + el.w / 2)} ${m(el.y + el.h / 2)})">${body}</g>`;
}

export type RenderOpts = { print?: boolean; guides?: boolean; outline?: boolean; flat?: boolean };

/** Bayer 4x4 ordered-dither thresholds (0-255), the classic halftone screen. */
const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => ((v + 0.5) / 16) * 255);
/**
 * One printer dot: true = black. Hard mode matches the D289 rasterizer
 * (lum < 140). Halftone keeps solid black solid and pure white white, and
 * turns greys into a fine 4x4 ordered-dither screen (so a light logo behind a
 * QR prints as a pale texture instead of vanishing).
 */
export function inkBit(lum: number, alpha: number, x: number, y: number, halftone: boolean): boolean {
  if (alpha <= 127) return false;
  if (!halftone) return lum < 140;
  if (lum < 40) return true;
  if (lum > 245) return false;
  return lum < BAYER4[(y & 3) * 4 + (x & 3)];
}

/**
 * The label as SVG. `print` = final artwork, oriented as the roll comes out of
 * the printer (landscape designs are turned 90 deg). Otherwise design space.
 * `flat` = print ink but kept in design space (the scan check uses it).
 */
export function renderDesign(d: QrLabelDesign, k: LabelTokens, o: RenderOpts = {}): string {
  const stock = designStock(d);
  const { W, H } = designSize(d);
  const parts = d.elements.map((el, i) => renderEl(el, k, { print: !!o.print, uid: `q${i}${el.id}` })).join("");
  const guides: string[] = [];
  if (o.guides && !o.print) {
    const s = safeArea(d);
    guides.push(`<rect x="${m(s.x)}" y="${m(s.y)}" width="${m(s.w)}" height="${m(s.h)}" fill="none" stroke="#3b82f6" stroke-width="5" stroke-dasharray="25 20" opacity="0.7"/>`);
  }
  if (o.outline && !o.print) {
    guides.push(
      stock.shape === "circle"
        ? `<circle cx="${m(W / 2)}" cy="${m(H / 2)}" r="${m(W / 2 - 0.005)}" fill="none" stroke="#9ca3af" stroke-width="8"/>`
        : `<rect x="${m(0.005)}" y="${m(0.005)}" width="${m(W - 0.01)}" height="${m(H - 0.01)}" rx="${m(stock.form === "die-cut" ? 0.06 : 0)}" fill="none" stroke="#9ca3af" stroke-width="8"/>`,
    );
  }
  if (o.print && d.landscape && !o.flat) {
    const PW = stock.acrossIn;
    const PH = stock.feedIn;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${PW}in" height="${PH}in" viewBox="0 0 ${m(PW)} ${m(PH)}"><g transform="translate(${m(PW)} 0) rotate(90)">${parts}</g></svg>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}in" height="${H}in" viewBox="0 0 ${m(W)} ${m(H)}">${parts}${guides.join("")}</svg>`;
}

// ── Editing helpers ────────────────────────────────────────────────────────

export function snap(v: number, grid: number): number {
  return grid > 0 ? Math.round(v / grid) * grid : v;
}
export type AlignHow = "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom";
/** Align to the printable (safe) area. */
export function alignTo(el: DesignElement, how: AlignHow, area: { x: number; y: number; w: number; h: number }): DesignElement {
  const r = (n: number) => Math.round(n * 1000) / 1000;
  switch (how) {
    case "left":
      return { ...el, x: r(area.x) };
    case "hcenter":
      return { ...el, x: r(area.x + (area.w - el.w) / 2) };
    case "right":
      return { ...el, x: r(area.x + area.w - el.w) };
    case "top":
      return { ...el, y: r(area.y) };
    case "vcenter":
      return { ...el, y: r(area.y + (area.h - el.h) / 2) };
    case "bottom":
      return { ...el, y: r(area.y + area.h - el.h) };
  }
}
/** Axis-aligned bounds of a rotated box. */
export function rotatedBounds(el: Pick<Box, "x" | "y" | "w" | "h" | "rot">): { x0: number; y0: number; x1: number; y1: number } {
  const a = (el.rot * Math.PI) / 180;
  const cx = el.x + el.w / 2;
  const cy = el.y + el.h / 2;
  const hw = (Math.abs(Math.cos(a)) * el.w + Math.abs(Math.sin(a)) * el.h) / 2;
  const hh = (Math.abs(Math.sin(a)) * el.w + Math.abs(Math.cos(a)) * el.h) / 2;
  return { x0: cx - hw, y0: cy - hh, x1: cx + hw, y1: cy + hh };
}
export function moveLayer(els: DesignElement[], id: string, dir: "up" | "down" | "top" | "bottom"): DesignElement[] {
  const i = els.findIndex((e) => e.id === id);
  if (i < 0) return els;
  const out = els.slice();
  const [e] = out.splice(i, 1);
  const j = dir === "top" ? out.length : dir === "bottom" ? 0 : dir === "up" ? Math.min(out.length, i + 1) : Math.max(0, i - 1);
  out.splice(j, 0, e);
  return out;
}

// ── New elements & templates ───────────────────────────────────────────────

export function newQr(x: number, y: number, w: number, art: Partial<QrArt> = {}): QrElement {
  return { id: newElId(), type: "qr", x, y, w, h: w, rot: 0, art: sanitizeQrArt({ ...DEFAULT_QR_ART, ...art }) };
}
export function newText(x: number, y: number, w: number, h: number, text: string, p: Partial<TextElement> = {}): TextElement {
  return sanitizeElement({ type: "text", x, y, w, h, text, sizePt: 14, bold: true, ...p }) as TextElement;
}

export type StarterId = "big-qr" | "qr-caption" | "qr-side" | "logo-badge" | "serial-tags" | "curved-seal" | "blank";
export const STARTERS: { id: StarterId; label: string; blurb: string }[] = [
  { id: "qr-caption", label: "QR + caption", blurb: "A big QR with a bold line underneath." },
  { id: "qr-side", label: "QR + side text", blurb: "QR on the left, headline and details on the right. Reads along the tape." },
  { id: "big-qr", label: "Biggest QR", blurb: "Just the QR, as big as the label allows." },
  { id: "logo-badge", label: "Logo in the middle", blurb: "Rounded QR with your logo in the centre (level H)." },
  { id: "curved-seal", label: "Round seal", blurb: "Circle frame, QR in the middle, text bent round the top and bottom." },
  { id: "serial-tags", label: "Numbered tags", blurb: "Every label gets the next number, in the text and in the QR." },
  { id: "blank", label: "Blank", blurb: "Start from nothing." },
];

export function starterDesign(id: StarterId, stockId = DEFAULT_STOCK_ID, lengthIn = 3): QrLabelDesign {
  const landscape = id === "qr-side";
  // Side text needs room beside a full-height QR: at least 4" of tape.
  if (landscape) lengthIn = Math.max(lengthIn, 4);
  const base = sanitizeDesign({ stockId, lengthIn, landscape, name: STARTERS.find((s) => s.id === id)?.label ?? "QR label" });
  const a = safeArea(base);
  const side = Math.min(a.w, a.h);
  const els: DesignElement[] = [];
  const url = "https://greenwaymarijuana.com";
  switch (id) {
    case "big-qr":
      els.push(newQr(a.x + (a.w - side) / 2, a.y + (a.h - side) / 2, side));
      break;
    case "qr-caption": {
      const cap = Math.min(0.45, a.h * 0.22);
      const q = Math.min(a.w, a.h - cap);
      els.push(newQr(a.x + (a.w - q) / 2, a.y, q, { module: "dots", eyeFrame: "rounded", eyeBall: "circle" }));
      els.push(newText(a.x, a.y + q, a.w, cap, "SCAN FOR OUR MENU", { sizePt: 18, font: "sansBlack", spacing: 6 }));
      break;
    }
    case "qr-side": {
      const q = a.h;
      els.push(newQr(a.x, a.y, q, { module: "rounded", eyeFrame: "cushion", eyeBall: "rounded" }));
      const tx = a.x + q + 0.08;
      els.push(newText(tx, a.y, a.w - q - 0.08, a.h * 0.55, "Greenway Marijuana", { sizePt: 28, font: "sansBlack", align: "left", valign: "bottom" }));
      els.push(newText(tx, a.y + a.h * 0.58, a.w - q - 0.08, a.h * 0.4, "Scan for today's menu + deals", { sizePt: 14, bold: false, align: "left", valign: "top" }));
      break;
    }
    case "logo-badge":
      els.push(newQr(a.x + (a.w - side) / 2, a.y + (a.h - side) / 2, side, { module: "rounded", eyeFrame: "rounded", eyeBall: "rounded", logo: { ...DEFAULT_QR_ART.logo, mode: "center" } }));
      break;
    case "curved-seal": {
      const s = side;
      const x = a.x + (a.w - s) / 2;
      const y = a.y + (a.h - s) / 2;
      els.push(sanitizeElement({ type: "shape", shape: "ellipse", x, y, w: s, h: s, strokePt: 2 }) as DesignElement);
      const q = s * 0.5;
      els.push(newQr(x + (s - q) / 2, y + (s - q) / 2, q, { module: "dots", eyeFrame: "circle", eyeBall: "circle", quiet: 1 }));
      els.push(newText(x + s * 0.1, y + s * 0.04, s * 0.8, s * 0.2, "GREENWAY MARIJUANA", { curve: -150, sizePt: 12, font: "sansBlack", spacing: 8 }));
      els.push(newText(x + s * 0.1, y + s * 0.76, s * 0.8, s * 0.2, "SCAN ME", { curve: 120, sizePt: 12, font: "sansBlack", spacing: 12 }));
      break;
    }
    case "serial-tags": {
      const cap = Math.min(0.4, a.h * 0.25);
      const q = Math.min(a.w, a.h - cap);
      els.push(newQr(a.x + (a.w - q) / 2, a.y, q, { content: { kind: "url", value: `${url}/?tag={n}` }, module: "square", moduleScale: 100, eyeFrame: "square", eyeBall: "square" }));
      els.push(newText(a.x, a.y + q, a.w, cap, "No. {n}", { sizePt: 16, font: "mono" }));
      base.batch = { ...base.batch, mode: "serial", count: 10, start: 1, pad: 4 };
      break;
    }
    case "blank":
      break;
  }
  base.elements = els;
  return base;
}

// ── Checks ─────────────────────────────────────────────────────────────────

export type DesignWarn = { level: "block" | "warn" | "info"; text: string; elId?: string };

export function designChecks(d: QrLabelDesign, k: LabelTokens): DesignWarn[] {
  const out: DesignWarn[] = [];
  const area = safeArea(d);
  const { W, H } = designSize(d);
  const visible = d.elements.filter((e) => !e.hidden);
  if (!visible.length) out.push({ level: "block", text: "The label is empty. Add a QR code or some text." });
  visible.forEach((e, i) => {
    const name = `${e.type === "qr" ? "QR code" : e.type === "code128" ? "Barcode" : e.type[0].toUpperCase() + e.type.slice(1)} ${i + 1}`;
    const bb = rotatedBounds(e);
    const tol = 0.004;
    if (bb.x1 < 0 || bb.y1 < 0 || bb.x0 > W || bb.y0 > H) out.push({ level: "warn", text: `${name} is off the label.`, elId: e.id });
    else if (bb.x0 < area.x - tol || bb.y0 < area.y - tol || bb.x1 > area.x + area.w + tol || bb.y1 > area.y + area.h + tol)
      out.push({ level: e.type === "qr" || e.type === "code128" ? "warn" : "info", text: `${name} goes past the printable area (blue dashes) and will be cut off there.`, elId: e.id });
    if (e.type === "qr") {
      const b = buildQrArt(e.art, k);
      if (!b.ok) out.push({ level: "block", text: `${name}: ${b.error}`, elId: e.id });
      else for (const w of qrArtChecks(b, e.art, e.w, DESIGN_DPI) as QrArtWarn[]) out.push({ ...w, text: `${name}: ${w.text}`, elId: e.id });
      if (e.rot % 90 !== 0) out.push({ level: "info", text: `${name} is turned ${e.rot} deg. Phones read it, but straight or 90-deg turns print the crispest dots.`, elId: e.id });
    }
    if (e.type === "text") {
      const t = fillText(e.text, k);
      if (t.trim()) {
        const f = fitText(e, t);
        if (f.pt < 5) out.push({ level: "warn", text: `${name} shrank to ${f.pt} pt to fit; under 5 pt is hard to read. Make the box bigger.`, elId: e.id });
        if (!e.fit) {
          const too = f.lines.some((l) => measureIn(l, f.pt, e) > (e.curve ? arcLength(e) : e.w) + 0.01);
          if (too) out.push({ level: "warn", text: `${name} is wider than its box. Turn on "shrink to fit" or widen it.`, elId: e.id });
        }
        if (e.italic && f.pt < 7) out.push({ level: "info", text: `${name}: small italic text prints softer on a thermal head.`, elId: e.id });
      }
    }
    if (e.type === "image" && !e.src) out.push({ level: "info", text: `${name} has no picture yet.`, elId: e.id });
    if (e.type === "code128") {
      const v = fillText(e.value, k);
      const c = v ? code128Svg(v, { quietModules: 10 }) : null;
      if (!c?.ok) out.push({ level: "block", text: `${name}: ${v ? c?.error ?? "can't encode" : "enter a value"}.`, elId: e.id });
      else {
        const mil = (e.w / c.widthModules) * 1000;
        if (mil < 7.5) out.push({ level: "warn", text: `${name}: bars are ${mil.toFixed(1)} mil (under 7.5 mil scanners struggle). Widen it or shorten the value.`, elId: e.id });
      }
    }
  });
  const b = expandBatch(d);
  if (b.capped) out.push({ level: "warn", text: `Only the first ${MAX_BATCH_LABELS} labels are printed per run. Print the rest in another run.` });
  if (d.batch.mode !== "none" && !d.elements.some((e) => (e.type === "text" && /\{(n|data|col\d)\}/.test(e.text)) || (e.type === "qr" && /\{(n|data|col\d)\}/.test(JSON.stringify(e.art.content))) || (e.type === "code128" && /\{(n|data|col\d)\}/.test(e.value))))
    out.push({ level: "info", text: "Batch is on, but nothing uses {n} / {data} / {col1}, so every label will be the same." });
  return out;
}

/**
 * "Make it scan": gentle fixes for a QR that fails the scan check, smallest
 * visual change first. The studio tries each on the real printer-dot image
 * and keeps the first that reads (so the look changes as little as possible).
 */
export function scanFixes(a: QrArt): { label: string; art: QrArt }[] {
  const out: { label: string; art: QrArt }[] = [];
  const push = (label: string, p: Partial<QrArt>) => out.push({ label, art: sanitizeQrArt({ ...a, ...p, logo: { ...a.logo, ...(p.logo ?? {}) } }) });
  if (a.moduleScale < 100) push("Bigger dot shapes", { moduleScale: 100 });
  if (a.quiet < 4) push("Standard quiet zone", { quiet: 4 });
  if (!["square", "rounded", "circle"].includes(a.eyeBall)) push("Rounded eye centres", { eyeBall: "rounded" });
  if (a.eyeFrame === "dots" || a.eyeFrame === "leaf") push("Rounded eye frames", { eyeFrame: "rounded" });
  if (a.logo.mode === "center" && a.logo.src && a.logo.sizePct > 16) push("Smaller centre logo", { logo: { ...a.logo, sizePct: 16 } });
  if (a.logo.mode === "behind" && a.logo.src && a.logo.tone > 25) push("Lighter logo behind", { logo: { ...a.logo, tone: 25 } });
  if (a.level !== "auto" && a.level !== "H") push("More error correction (H)", { level: "H" });
  // Combined: keep the dot shape, make everything else as sturdy as possible.
  push("Sturdy version of this style", {
    moduleScale: 100,
    quiet: Math.max(a.quiet, 4),
    eyeBall: ["square", "rounded", "circle"].includes(a.eyeBall) ? a.eyeBall : "rounded",
    eyeFrame: a.eyeFrame === "dots" || a.eyeFrame === "leaf" ? "rounded" : a.eyeFrame,
    logo: { ...a.logo, sizePct: a.logo.mode === "center" ? Math.min(a.logo.sizePct, 16) : a.logo.sizePct, tone: Math.min(a.logo.tone, 25) },
  });
  if (a.module !== "rounded" && a.module !== "square") push("Rounded squares (the sturdiest designer shape)", { module: "rounded", moduleScale: 100, quiet: Math.max(a.quiet, 4) });
  return out;
}

export function designChars(d: QrLabelDesign): number {
  return JSON.stringify(d).length;
}

// ── Self-tests ─────────────────────────────────────────────────────────────

export function __runQrLabelTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (c: boolean, msg: string) => {
    if (c) passed++;
    else {
      failed++;
      console.error("FAIL qr-label-core:", msg);
    }
  };
  const d0 = sanitizeDesign({});
  ok(d0.stockId === DEFAULT_STOCK_ID && d0.elements.length === 0 && d0.copies === 1, "defaults");
  ok(sanitizeDesign({ stockId: "nope" }).stockId === DEFAULT_STOCK_ID, "unknown stock -> everyday roll");
  const sz = designSize({ stockId: DEFAULT_STOCK_ID, lengthIn: 3, landscape: false });
  const szL = designSize({ stockId: DEFAULT_STOCK_ID, lengthIn: 3, landscape: true });
  ok(Math.abs(sz.W - 62 / 25.4) < 0.01 && sz.H === 3 && szL.W === 3 && Math.abs(szL.H - sz.W) < 1e-6, "landscape swaps the design space");
  ok(inkBit(0, 255, 0, 0, true) && !inkBit(255, 255, 3, 3, true) && !inkBit(0, 0, 0, 0, false), "halftone keeps black black, white white, clear clear");
  { let on = 0; for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) on += inkBit(128, 255, x, y, true) ? 1 : 0; ok(on >= 7 && on <= 9, "50% grey dithers to about half the dots"); }
  ok(inkBit(139, 255, 0, 0, false) && !inkBit(141, 255, 0, 0, false), "hard mode matches the D289 cut-off");
  { const dl = { ...starterDesign("qr-side") }; ok(renderDesign(dl, { n: "1", data: "", date: "" }, { print: true, flat: true }).indexOf("rotate(90)") < 0 && renderDesign(dl, { n: "1", data: "", date: "" }, { print: true }).includes("rotate(90)"), "flat print stays in design space"); }
  {
    const fx = scanFixes(sanitizeQrArt({ ...DEFAULT_QR_ART, module: "star", eyeBall: "star", moduleScale: 80, quiet: 2 }));
    ok(fx[0].art.moduleScale === 100 && fx.some((x) => x.art.eyeBall === "rounded") && fx[fx.length - 1].art.module === "rounded", "scan fixes go from small to big changes");
    ok(starterDesign("qr-side").lengthIn >= 4, "side-text starter gets room for its text");
  }
  const sa = safeArea({ stockId: DEFAULT_STOCK_ID, lengthIn: 3, landscape: false });
  ok(sa.x > 0 && sa.y > 0 && sa.x + sa.w < sz.W && sa.y + sa.h < sz.H, "safe area inside the label");

  for (const s of STARTERS) {
    const d = starterDesign(s.id);
    const k = expandBatch(d).labels[0];
    const svg = renderDesign(d, k, { guides: true, outline: true });
    const p = renderDesign(d, k, { print: true });
    ok(svg.startsWith("<svg") && p.startsWith("<svg") && !p.includes("#3b82f6"), `starter ${s.id} renders; print has no guides`);
    ok(!designChecks(d, k).some((w) => w.level === "block") || s.id === "blank", `starter ${s.id} has no blocking problem`);
    ok(sanitizeDesign(JSON.parse(JSON.stringify(d))).elements.length === d.elements.length, `starter ${s.id} round-trips`);
  }
  ok(designChecks(starterDesign("blank"), expandBatch(d0).labels[0]).some((w) => w.level === "block"), "empty label blocked");

  const side = starterDesign("qr-side");
  const ps = renderDesign(side, expandBatch(side).labels[0], { print: true });
  ok(ps.includes("rotate(90)") && ps.includes(`width="${designStock(side).acrossIn}in"`), "landscape printed turned 90 deg, roll-width wide");

  // Rotation + curve.
  const t = newText(0.2, 0.2, 1.5, 0.4, "Hello", { rot: 90 });
  ok(renderEl(t, { n: "1", data: "", date: "" }, { print: true, uid: "t" }).includes("rotate(90 "), "text rotates about its centre");
  const tc = newText(0.2, 0.2, 1.5, 0.4, "Curved", { curve: 120 });
  const tcs = renderEl(tc, { n: "1", data: "", date: "" }, { print: true, uid: "c" });
  ok(tcs.includes("<textPath") && tcs.includes('id="c-arc"'), "curved text on a path");
  ok(sanitizeElement({ type: "text", rot: -90 })!.rot === 270 && sanitizeElement({ type: "text", rot: 450 })!.rot === 90, "rotation normalised 0-359");
  const inv = renderEl(newText(0, 0, 1, 0.3, "X", { invert: true }), { n: "", data: "", date: "" }, { print: true, uid: "i" });
  ok(inv.includes('fill="#000"') && inv.includes('fill="#fff"'), "white-on-black text");

  // Fit.
  const big = newText(0, 0, 1, 0.3, "A long line of words that will not fit at forty points", { sizePt: 40 });
  const f = fitText(big, big.text);
  ok(f.pt < 40 && f.lines.every((l) => measureIn(l, f.pt, big) <= 1 + 1e-6), "shrink to fit width");
  ok(fitText({ ...big, fit: false }, big.text).pt === 40, "fit off keeps the size");
  ok(wrapLines("a\nb c", 10, 10, big).length === 2, "explicit newlines kept");

  // Batch.
  const ser = sanitizeDesign({ batch: { mode: "serial", start: 7, count: 3, pad: 4, step: 5 } });
  ok(expandBatch(ser).labels.map((l) => l.n).join(",") === "0007,0012,0017", "serial numbers");
  ok(expandBatch(sanitizeDesign({ batch: { mode: "serial", count: 9999 } })).labels.length === MAX_BATCH_LABELS, "serial capped");
  const rows = sanitizeDesign({ batch: { mode: "rows", rows: "Blue Dream|3.5g\n\nOG Kush|1g\n" } });
  const rl = expandBatch(rows).labels;
  ok(rl.length === 2 && fillText("{col1} - {col2}", rl[1]) === "OG Kush - 1g", "pasted rows + columns");
  ok(fillText("{date}", { n: "", data: "", date: "1/2/2026" }) === "1/2/2026", "date token");
  const tag = starterDesign("serial-tags");
  const l3 = expandBatch(tag).labels[2];
  ok(renderDesign(tag, l3, { print: true }).includes("No. 0003"), "serial in printed text");

  // Helpers.
  const q = newQr(0, 0, 1);
  ok(alignTo(q, "hcenter", { x: 0, y: 0, w: 3, h: 2 }).x === 1 && alignTo(q, "bottom", { x: 0, y: 0, w: 3, h: 2 }).y === 1, "align to safe area");
  const rb = rotatedBounds({ x: 0, y: 0, w: 2, h: 1, rot: 90 });
  ok(Math.abs(rb.x1 - rb.x0 - 1) < 1e-9 && Math.abs(rb.y1 - rb.y0 - 2) < 1e-9, "rotated bounds");
  ok(snap(0.07, 0.0625) === 0.0625 && snap(0.07, 0) === 0.07, "snap");
  const a = newQr(0, 0, 1);
  const b = newText(0, 0, 1, 1, "x");
  ok(moveLayer([a, b], a.id, "top")[1].id === a.id && moveLayer([a, b], b.id, "bottom")[0].id === b.id, "layer order");
  ok(sanitizeElement({ type: "qr", w: 1.2, h: 5 })!.h === 1.2, "QR stays square");
  ok(sanitizeElement({ type: "script" }) === null && sanitizeElement({ type: "image", src: "javascript:alert(1)" })!.type === "image" && (sanitizeElement({ type: "image", src: "javascript:alert(1)" }) as ImageElement).src === null, "unknown/unsafe refused");
  const off = sanitizeDesign({ elements: [{ type: "qr", x: 2.3, y: 0.1, w: 1 }] });
  ok(designChecks(off, expandBatch(off).labels[0]).some((w) => w.text.includes("printable area")), "past the printable area warned");
  const bc = sanitizeDesign({ elements: [{ type: "code128", x: 0.1, y: 0.1, w: 2, h: 0.6, value: "GW-{n}" }], batch: { mode: "serial", count: 2 } });
  const bcs = renderDesign(bc, expandBatch(bc).labels[1], { print: true });
  ok(bcs.includes("GW-002") && bcs.includes("<rect"), "code128 with serial");
  ok(!renderDesign(bc, expandBatch(bc).labels[0], { print: true }).includes('fill="#fff"'), "barcode has no white background (transparent)");
  ok(sanitizeDesign({ elements: Array.from({ length: 99 }, () => ({ type: "text" })) }).elements.length === MAX_ELEMENTS, "element cap");
  return { passed, failed };
}
