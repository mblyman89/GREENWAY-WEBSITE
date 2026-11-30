/**
 * D290 - designer QR codes for labels ("dots, stars, diamonds, pot leafs ...
 * place my logo in the middle or behind the qr code ... made without a
 * background"). Pure. Builds on our own encoder (qr-core, ISO/IEC 18004).
 *
 * Output is in MODULE units (1 module = 1 unit, symbol origin top-left), so
 * the caller drops it into any box with a viewBox and it stays vector-sharp.
 * Nothing paints a background: the code is transparent unless the design
 * adds a box behind it, so a logo or artwork can sit behind it.
 *
 * Expert rules built in (each one is a check, not a rule of thumb you have to
 * remember):
 *  - finder "eyes" are drawn as one ring + one ball so a fancy look can never
 *    break the 1:1:3:1:1 pattern scanners hunt for;
 *  - a centre logo forces error-correction level H (~30% recoverable) and
 *    knocks the modules out cleanly instead of covering them;
 *  - "pixel-perfect" snaps the printed size so every module is a whole number
 *    of printer dots (no uneven modules from rounding at 300 dpi);
 *  - fancy shapes need enough dots per module to show; we say when they won't.
 * The final word on "does it scan" is an actual decode of the printed raster
 * (src/lib/printing/qr-verify-client.ts), not these heuristics.
 *
 * Sources: ISO/IEC 18004:2015 (finder 1:1:3:1:1, quiet zone 4X, EC levels
 * L/M/Q/H ~7/15/25/30%, alignment-pattern table Annex E).
 */
import { encodeQr, type QrEcLevel } from "./qr-core";
import { qrPayload, type QrContent } from "./qr-design-core";

export type ModuleShape =
  | "square"
  | "rounded"
  | "dots"
  | "diamond"
  | "star"
  | "leaf"
  | "heart"
  | "plus"
  | "hexagon"
  | "fluid"
  | "vbars"
  | "hbars";
export type EyeFrame = "square" | "rounded" | "circle" | "leaf" | "cushion" | "dots";
export type EyeBall = "square" | "rounded" | "circle" | "diamond" | "star" | "leaf" | "heart";
export type LogoMode = "none" | "center" | "behind";
export type QrLevelChoice = "auto" | QrEcLevel;
export type GradientKind = "none" | "linear" | "radial";

export const MODULE_SHAPES: { id: ModuleShape; label: string; ink: number }[] = [
  { id: "square", label: "Classic squares", ink: 1 },
  { id: "rounded", label: "Rounded squares", ink: 0.92 },
  { id: "dots", label: "Dots", ink: 0.785 },
  { id: "fluid", label: "Fluid (joined)", ink: 0.97 },
  { id: "diamond", label: "Diamonds", ink: 0.5 },
  { id: "star", label: "Stars", ink: 0.37 },
  { id: "leaf", label: "Pot leaves", ink: 0.36 },
  { id: "heart", label: "Hearts", ink: 0.6 },
  { id: "plus", label: "Crosses", ink: 0.56 },
  { id: "hexagon", label: "Hexagons", ink: 0.65 },
  { id: "vbars", label: "Vertical bars", ink: 0.85 },
  { id: "hbars", label: "Horizontal bars", ink: 0.85 },
];
export const EYE_FRAMES: { id: EyeFrame; label: string }[] = [
  { id: "square", label: "Square" },
  { id: "rounded", label: "Rounded" },
  { id: "cushion", label: "Cushion" },
  { id: "circle", label: "Circle" },
  { id: "leaf", label: "Leaf corner" },
  { id: "dots", label: "Dotted" },
];
export const EYE_BALLS: { id: EyeBall; label: string }[] = [
  { id: "square", label: "Square" },
  { id: "rounded", label: "Rounded" },
  { id: "circle", label: "Circle" },
  { id: "diamond", label: "Diamond" },
  { id: "star", label: "Star" },
  { id: "leaf", label: "Pot leaf" },
  { id: "heart", label: "Heart" },
];

export type QrArt = {
  content: QrContent;
  level: QrLevelChoice;
  module: ModuleShape;
  /** Shape size inside its cell, 50-100 %. */
  moduleScale: number;
  eyeFrame: EyeFrame;
  eyeBall: EyeBall;
  logo: {
    mode: LogoMode;
    /** data: URL (PNG/JPEG/WebP/SVG) so it prints offline and inside a canvas. */
    src: string | null;
    /** centre: width of the knock-out, % of the symbol (8-30). behind: logo width % (30-100). */
    sizePct: number;
    shape: "square" | "circle";
    /** Clear margin round a centre logo, in modules (0-3). */
    pad: number;
    /** Behind: how dark the logo prints, 5-100 % (lighter scans better). */
    tone: number;
  };
  /** Quiet zone in modules (0-8). The spec wants 4; 0 is allowed when the label edge or a white box provides it. */
  quiet: number;
  /** White outline round each module, so dots stay readable over artwork. */
  halo: boolean;
  /** Screen / download colours. The Brother prints black, so print mode uses black. */
  color: { fg: string; eye: string; gradient: GradientKind; fg2: string; angle: number };
};

export const DEFAULT_QR_ART: QrArt = {
  content: { kind: "url", value: "https://greenwaymarijuana.com" },
  level: "auto",
  module: "rounded",
  moduleScale: 92,
  eyeFrame: "rounded",
  eyeBall: "rounded",
  logo: { mode: "none", src: null, sizePct: 22, shape: "square", pad: 1, tone: 25 },
  quiet: 4,
  halo: false,
  color: { fg: "#000000", eye: "#000000", gradient: "none", fg2: "#1f6f3f", angle: 45 },
};

const HEX = /^#[0-9a-f]{6}$/i;
export const LOGO_MAX_CHARS = 700_000;
const DATA_IMG = /^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/;
export function safeDataImage(v: unknown): string | null {
  return typeof v === "string" && v.length <= LOGO_MAX_CHARS && DATA_IMG.test(v) ? v : null;
}
const clampN = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n))) : d;
};
const pick = <T extends string>(v: unknown, list: { id: T }[], d: T): T => list.find((x) => x.id === v)?.id ?? d;
const hex = (v: unknown, d: string) => (typeof v === "string" && HEX.test(v) ? v.toLowerCase() : d);

const KINDS = ["url", "tel", "sms", "email", "map", "wifi", "vcard", "text"] as const;
function cleanContent(raw: unknown): QrContent {
  const c = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const s = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : "");
  const kind = (KINDS as readonly string[]).includes(String(c.kind)) ? (c.kind as QrContent["kind"]) : "url";
  const out: QrContent = { kind, value: s(c.value, 900) };
  for (const k of ["body", "ssid", "password", "name", "org", "email", "url", "address"] as const) if (typeof c[k] === "string" && c[k]) out[k] = s(c[k], 200);
  if (c.security === "WPA" || c.security === "WEP" || c.security === "nopass") out.security = c.security;
  const u = c.utm as Record<string, unknown> | undefined;
  if (u && typeof u === "object") out.utm = { source: s(u.source, 60), medium: s(u.medium, 60), campaign: s(u.campaign, 80) };
  return out;
}

export function sanitizeQrArt(raw: unknown): QrArt {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_QR_ART;
  const lg = (r.logo && typeof r.logo === "object" ? r.logo : {}) as Record<string, unknown>;
  const co = (r.color && typeof r.color === "object" ? r.color : {}) as Record<string, unknown>;
  const mode: LogoMode = lg.mode === "center" || lg.mode === "behind" ? lg.mode : "none";
  const level: QrLevelChoice = r.level === "L" || r.level === "M" || r.level === "Q" || r.level === "H" ? r.level : "auto";
  return {
    content: cleanContent(r.content ?? d.content),
    level,
    module: pick(r.module, MODULE_SHAPES, d.module),
    moduleScale: clampN(r.moduleScale, 50, 100, d.moduleScale),
    eyeFrame: pick(r.eyeFrame, EYE_FRAMES, d.eyeFrame),
    eyeBall: pick(r.eyeBall, EYE_BALLS, d.eyeBall),
    logo: {
      mode,
      src: safeDataImage(lg.src),
      sizePct: mode === "behind" ? clampN(lg.sizePct, 30, 100, 80) : clampN(lg.sizePct, 8, 30, d.logo.sizePct),
      shape: lg.shape === "circle" ? "circle" : "square",
      pad: clampN(lg.pad, 0, 3, d.logo.pad),
      tone: clampN(lg.tone, 5, 100, d.logo.tone),
    },
    quiet: clampN(r.quiet, 0, 8, d.quiet),
    halo: r.halo === true,
    color: {
      fg: hex(co.fg, d.color.fg),
      eye: hex(co.eye, d.color.eye),
      gradient: co.gradient === "linear" || co.gradient === "radial" ? co.gradient : "none",
      fg2: hex(co.fg2, d.color.fg2),
      angle: clampN(co.angle, 0, 359, d.color.angle),
    },
  };
}

// ── Geometry helpers (absolute coords, module units) ───────────────────────

const f = (n: number) => String(Math.round(n * 1000) / 1000);

/** Rectangle with its own radius per corner [tl, tr, br, bl]. cw=false winds the other way (a hole). */
export function cornerRect(x: number, y: number, w: number, h: number, rr: [number, number, number, number], cw = true): string {
  const lim = Math.min(w, h) / 2;
  const [tl, tr, br, bl] = rr.map((r) => Math.max(0, Math.min(r, lim)));
  const arc = (r: number, ex: number, ey: number, sweep: 0 | 1) => (r > 0 ? `A${f(r)} ${f(r)} 0 0 ${sweep} ${f(ex)} ${f(ey)}` : `L${f(ex)} ${f(ey)}`);
  if (cw)
    return (
      `M${f(x + tl)} ${f(y)}L${f(x + w - tr)} ${f(y)}${arc(tr, x + w, y + tr, 1)}L${f(x + w)} ${f(y + h - br)}${arc(br, x + w - br, y + h, 1)}` +
      `L${f(x + bl)} ${f(y + h)}${arc(bl, x, y + h - bl, 1)}L${f(x)} ${f(y + tl)}${arc(tl, x + tl, y, 1)}Z`
    );
  return (
    `M${f(x + tl)} ${f(y)}${arc(tl, x, y + tl, 0)}L${f(x)} ${f(y + h - bl)}${arc(bl, x + bl, y + h, 0)}L${f(x + w - br)} ${f(y + h)}` +
    `${arc(br, x + w, y + h - br, 0)}L${f(x + w)} ${f(y + tr)}${arc(tr, x + w - tr, y, 0)}Z`
  );
}
function circ(cx: number, cy: number, r: number, cw = true): string {
  const s = cw ? 1 : 0;
  return `M${f(cx - r)} ${f(cy)}A${f(r)} ${f(r)} 0 1 ${s} ${f(cx + r)} ${f(cy)}A${f(r)} ${f(r)} 0 1 ${s} ${f(cx - r)} ${f(cy)}Z`;
}
function poly(pts: Array<[number, number]>): string {
  return pts.map(([x, y], i) => `${i ? "L" : "M"}${f(x)} ${f(y)}`).join("") + "Z";
}
function starPts(cx: number, cy: number, R: number, r: number, points = 5): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 0; i < points * 2; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / points;
    const rad = i % 2 === 0 ? R : r;
    out.push([cx + rad * Math.cos(a), cy + rad * Math.sin(a)]);
  }
  return out;
}
/** Cannabis leaf inside a box of side s centred on (cx, cy): 7 leaflets + stem. */
export function potLeaf(cx: number, cy: number, s: number): string {
  const bx = cx;
  const by = cy + 0.28 * s;
  const leaflets: Array<[number, number, number]> = [
    [0, 0.78, 0.13],
    [32, 0.66, 0.11],
    [-32, 0.66, 0.11],
    [68, 0.5, 0.09],
    [-68, 0.5, 0.09],
    [105, 0.28, 0.06],
    [-105, 0.28, 0.06],
  ];
  let p = "";
  for (const [deg, L, W] of leaflets) {
    const a = (deg * Math.PI) / 180;
    const dx = Math.sin(a);
    const dy = -Math.cos(a);
    const px = Math.cos(a);
    const py = Math.sin(a);
    const tx = bx + L * s * dx;
    const ty = by + L * s * dy;
    const mx = bx + 0.5 * L * s * dx;
    const my = by + 0.5 * L * s * dy;
    const w = 2 * W * s;
    // Clockwise on screen, like every other shape, so overlaps add up under the nonzero rule.
    p += `M${f(bx)} ${f(by)}Q${f(mx - px * w)} ${f(my - py * w)} ${f(tx)} ${f(ty)}Q${f(mx + px * w)} ${f(my + py * w)} ${f(bx)} ${f(by)}Z`;
  }
  const sw = 0.03 * s;
  p += poly([
    [bx - sw, by - 0.02 * s],
    [bx + sw, by - 0.02 * s],
    [bx + sw, cy + 0.48 * s],
    [bx - sw, cy + 0.48 * s],
  ]);
  return p;
}
function heart(cx: number, cy: number, s: number): string {
  const r = 0.24 * s;
  return `M${f(cx)} ${f(cy + 0.4 * s)}L${f(cx - 0.47 * s)} ${f(cy - 0.04 * s)}A${f(r)} ${f(r)} 0 0 1 ${f(cx)} ${f(cy - 0.3 * s)}A${f(r)} ${f(r)} 0 0 1 ${f(cx + 0.47 * s)} ${f(cy - 0.04 * s)}Z`;
}
function hexagon(cx: number, cy: number, s: number): string {
  const R = s / 2;
  const pts: Array<[number, number]> = [];
  for (let k = 0; k < 6; k++) {
    const a = -Math.PI / 2 + (k * Math.PI) / 3;
    pts.push([cx + R * Math.cos(a) * 0.98, cy + R * Math.sin(a)]);
  }
  return poly(pts);
}
function plus(cx: number, cy: number, s: number): string {
  const h = s / 2;
  const t = s * 0.18;
  return poly([
    [cx - t, cy - h], [cx + t, cy - h], [cx + t, cy - t], [cx + h, cy - t], [cx + h, cy + t], [cx + t, cy + t],
    [cx + t, cy + h], [cx - t, cy + h], [cx - t, cy + t], [cx - h, cy + t], [cx - h, cy - t], [cx - t, cy - t],
  ]);
}

/** One module shape centred in its cell. */
function moduleShape(shape: ModuleShape, x: number, y: number, s: number): string {
  const cx = x + 0.5;
  const cy = y + 0.5;
  const o = (1 - s) / 2;
  switch (shape) {
    case "square":
      return cornerRect(x + o, y + o, s, s, [0, 0, 0, 0]);
    case "rounded":
      return cornerRect(x + o, y + o, s, s, [s * 0.32, s * 0.32, s * 0.32, s * 0.32]);
    case "dots":
      return circ(cx, cy, s / 2);
    case "diamond":
      return poly([[cx, cy - s / 2], [cx + s / 2, cy], [cx, cy + s / 2], [cx - s / 2, cy]]);
    case "star":
      return poly(starPts(cx, cy + 0.04 * s, (s / 2) * 1.08, (s / 2) * 0.5));
    case "leaf":
      return potLeaf(cx, cy, s);
    case "heart":
      return heart(cx, cy, s);
    case "plus":
      return plus(cx, cy, s);
    case "hexagon":
      return hexagon(cx, cy, s);
    default:
      return cornerRect(x + o, y + o, s, s, [0, 0, 0, 0]);
  }
}

function eyeFrame(style: EyeFrame, x: number, y: number, corner: 0 | 1 | 2): string {
  switch (style) {
    case "square":
      return cornerRect(x, y, 7, 7, [0, 0, 0, 0]) + cornerRect(x + 1, y + 1, 5, 5, [0, 0, 0, 0], false);
    case "rounded":
      return cornerRect(x, y, 7, 7, [2, 2, 2, 2]) + cornerRect(x + 1, y + 1, 5, 5, [1.2, 1.2, 1.2, 1.2], false);
    case "cushion":
      return cornerRect(x, y, 7, 7, [3.2, 3.2, 3.2, 3.2]) + cornerRect(x + 1, y + 1, 5, 5, [2.2, 2.2, 2.2, 2.2], false);
    case "circle":
      return circ(x + 3.5, y + 3.5, 3.5) + circ(x + 3.5, y + 3.5, 2.5, false);
    case "leaf": {
      // Sharp corner points at the middle of the code, round corners face out.
      const R = 3;
      const r = 2;
      const o: [number, number, number, number] = corner === 0 ? [R, 0, R, 0] : corner === 1 ? [0, R, 0, R] : [0, R, 0, R];
      const i: [number, number, number, number] = corner === 0 ? [r, 0, r, 0] : [0, r, 0, r];
      return cornerRect(x, y, 7, 7, o) + cornerRect(x + 1, y + 1, 5, 5, i, false);
    }
    case "dots": {
      let p = "";
      for (let k = 0; k < 7; k++)
        for (let j = 0; j < 7; j++) if (k === 0 || j === 0 || k === 6 || j === 6) p += circ(x + j + 0.5, y + k + 0.5, 0.6);
      return p;
    }
  }
}
function eyeBall(style: EyeBall, x: number, y: number, corner: 0 | 1 | 2): string {
  const bx = x + 2;
  const by = y + 2;
  switch (style) {
    case "square":
      return cornerRect(bx, by, 3, 3, [0, 0, 0, 0]);
    case "rounded":
      return cornerRect(bx, by, 3, 3, [0.9, 0.9, 0.9, 0.9]);
    case "circle":
      return circ(bx + 1.5, by + 1.5, 1.5);
    // Fancy balls are drawn OVER a solid 3x3 core that is only softened at the
    // corners, so the 1:1:3:1:1 finder ratio holds across, down and diagonally.
    case "diamond":
      return cornerRect(bx + 0.2, by + 0.2, 2.6, 2.6, [0.9, 0.9, 0.9, 0.9]) + poly([[bx + 1.5, by - 0.3], [bx + 3.3, by + 1.5], [bx + 1.5, by + 3.3], [bx - 0.3, by + 1.5]]);
    case "star":
      return cornerRect(bx + 0.2, by + 0.2, 2.6, 2.6, [1.1, 1.1, 1.1, 1.1]) + poly(starPts(bx + 1.5, by + 1.58, 1.9, 1.25));
    case "leaf":
      return cornerRect(bx + 0.2, by + 0.2, 2.6, 2.6, [1.2, 1.2, 1.2, 1.2]) + potLeaf(bx + 1.5, by + 1.5, 3.0);
    case "heart":
      return circ(bx + 1.5, by + 1.45, 1.25) + heart(bx + 1.5, by + 1.55, 3.9);
  }
  void corner;
  return "";
}

/** 5x5 alignment mark: ring + 1x1 centre, softened to match the eye frame. */
function alignMark(style: EyeFrame, x: number, y: number): string {
  const round = style === "circle" || style === "dots";
  if (round) return circ(x + 2.5, y + 2.5, 2.5) + circ(x + 2.5, y + 2.5, 1.5, false) + circ(x + 2.5, y + 2.5, 0.62);
  const r = style === "square" ? 0 : style === "rounded" || style === "leaf" ? 1.1 : 1.6;
  const ri = r * 0.55;
  return cornerRect(x, y, 5, 5, [r, r, r, r]) + cornerRect(x + 1, y + 1, 3, 3, [ri, ri, ri, ri], false) + cornerRect(x + 2, y + 2, 1, 1, [ri * 0.6, ri * 0.6, ri * 0.6, ri * 0.6]);
}

/** ISO/IEC 18004 Annex E alignment-pattern centres, versions 1-10. */
export const ALIGN_CENTRES: number[][] = [[], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

export type QrArtBuild =
  | {
      ok: true;
      payload: string;
      size: number;
      version: number;
      level: QrEcLevel;
      modulesPath: string;
      eyeFramePath: string;
      eyeBallPath: string;
      /** Alignment marks, always solid (ring + centre) in the eye-frame style. */
      alignPath: string;
      /** Centre-logo hole in module units (symbol coords). */
      hole: { x: number; y: number; w: number; shape: "square" | "circle" } | null;
      knockedOut: number;
      darkModules: number;
      /**
       * Behind-logo mode: a small white square at the centre of every LIGHT
       * module. Decoders sample module centres, so this keeps them clean
       * while the artwork still shows between them (the "halftone QR"
       * technique, Chu et al., ACM SIGGRAPH Asia 2013).
       */
      clearPath: string;
    }
  | { ok: false; error: string };

export function resolveLevel(art: Pick<QrArt, "level" | "logo">): QrEcLevel {
  if (art.logo.mode === "center" && art.logo.src) return "H";
  if (art.level !== "auto") return art.level;
  return art.logo.mode === "behind" && art.logo.src ? "H" : "Q";
}

/** Fill in {n}, {data}, {col1..5}, {date} before encoding. */
export function fillTokens(text: string, t: { n?: string; data?: string; date?: string }): string {
  const cols = (t.data ?? "").split(/\t|\|/).map((s) => s.trim());
  return text
    .replace(/\{n\}/g, t.n ?? "")
    .replace(/\{data\}/g, t.data ?? "")
    .replace(/\{col([1-5])\}/g, (_m, k: string) => cols[Number(k) - 1] ?? "")
    .replace(/\{date\}/g, t.date ?? "");
}
export function contentWithTokens(c: QrContent, t: { n?: string; data?: string; date?: string }): QrContent {
  const out: QrContent = { ...c, value: fillTokens(c.value, t) };
  for (const k of ["body", "name", "url", "address"] as const) if (c[k]) out[k] = fillTokens(String(c[k]), t);
  return out;
}

export function buildQrArt(art: QrArt, tokens: { n?: string; data?: string; date?: string } = {}): QrArtBuild {
  const payload = qrPayload(contentWithTokens(art.content, tokens));
  if (!payload) return { ok: false, error: "Fill in what the QR code should open (a full https:// link, phone, Wi-Fi name...)." };
  const level = resolveLevel(art);
  const q = encodeQr(payload, { level });
  if (!q.ok || q.size <= 0) return { ok: false, error: (q.error ?? "Too long.") + " Shorten it or use a lower error-correction level (a short link helps)." };
  const n = q.size;
  const inEye = (r: number, c: number) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
  // Alignment patterns (5x5 ring + centre) are drawn solid in the eye style, never as
  // decorative shapes: decoders find them by their ring, so a starry ring can't be found.
  const centres = ALIGN_CENTRES[q.version] ?? [];
  const aligns: Array<[number, number]> = [];
  for (const ar of centres)
    for (const ac of centres) {
      if ((ar === 6 && ac === 6) || (ar === 6 && ac === centres[centres.length - 1]) || (ar === centres[centres.length - 1] && ac === 6)) continue;
      aligns.push([ar, ac]);
    }
  const inAlign = (r: number, c: number) => aligns.some(([ar, ac]) => Math.abs(r - ar) <= 2 && Math.abs(c - ac) <= 2);
  let hole: { x: number; y: number; w: number; shape: "square" | "circle" } | null = null;
  if (art.logo.mode === "center" && art.logo.src) {
    const w = Math.max(3, (art.logo.sizePct / 100) * n);
    hole = { x: (n - w) / 2, y: (n - w) / 2, w, shape: art.logo.shape };
  }
  const pad = art.logo.pad;
  const inHole = (r: number, c: number) => {
    if (!hole) return false;
    const cx = c + 0.5;
    const cy = r + 0.5;
    if (hole.shape === "circle") return Math.hypot(cx - n / 2, cy - n / 2) <= hole.w / 2 + pad;
    return cx > hole.x - pad && cx < hole.x + hole.w + pad && cy > hole.y - pad && cy < hole.y + hole.w + pad;
  };
  let knocked = 0;
  let darkCount = 0;
  const dark: boolean[][] = q.modules.map((row, r) =>
    row.map((v, c) => {
      if (!v || inEye(r, c) || inAlign(r, c)) return false;
      if (inHole(r, c)) {
        knocked++;
        return false;
      }
      darkCount++;
      return true;
    }),
  );
  const isDark = (r: number, c: number) => r >= 0 && c >= 0 && r < n && c < n && dark[r][c];
  const s = art.moduleScale / 100;
  const parts: string[] = [];
  if (art.module === "vbars" || art.module === "hbars") {
    const vert = art.module === "vbars";
    const t = s * 0.92;
    const inset = (1 - t) / 2;
    for (let a = 0; a < n; a++) {
      let b = 0;
      while (b < n) {
        if (!(vert ? isDark(b, a) : isDark(a, b))) {
          b++;
          continue;
        }
        let run = 0;
        while (b + run < n && (vert ? isDark(b + run, a) : isDark(a, b + run))) run++;
        const rr = t / 2;
        parts.push(vert ? cornerRect(a + inset, b + inset, t, run - 2 * inset, [rr, rr, rr, rr]) : cornerRect(b + inset, a + inset, run - 2 * inset, t, [rr, rr, rr, rr]));
        b += run;
      }
    }
  } else if (art.module === "fluid") {
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++) {
        if (!isDark(r, c)) continue;
        const up = isDark(r - 1, c);
        const dn = isDark(r + 1, c);
        const lf = isDark(r, c - 1);
        const rt = isDark(r, c + 1);
        const R = 0.5;
        parts.push(cornerRect(c, r, 1, 1, [!up && !lf ? R : 0, !up && !rt ? R : 0, !dn && !rt ? R : 0, !dn && !lf ? R : 0]));
      }
  } else if (art.module === "square" && s >= 0.999) {
    for (let r = 0; r < n; r++) {
      let c = 0;
      while (c < n) {
        if (!isDark(r, c)) {
          c++;
          continue;
        }
        let run = 0;
        while (c + run < n && isDark(r, c + run)) run++;
        parts.push(`M${c} ${r}h${run}v1h${-run}z`);
        c += run;
      }
    }
  } else {
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (isDark(r, c)) parts.push(moduleShape(art.module, c, r, s));
  }
  const corners: Array<[number, number, 0 | 1 | 2]> = [[0, 0, 0], [n - 7, 0, 1], [0, n - 7, 2]];
  const eyeFramePath = corners.map(([x, y, k]) => eyeFrame(art.eyeFrame, x, y, k)).join("");
  const eyeBallPath = corners.map(([x, y, k]) => eyeBall(art.eyeBall, x, y, k)).join("");
  const alignPath = aligns
    .filter(([ar, ac]) => !inHole(ar, ac))
    .map(([ar, ac]) => alignMark(art.eyeFrame, ac - 2, ar - 2))
    .join("");
  let clearPath = "";
  if (art.logo.mode === "behind" && art.logo.src) {
    const k = 0.46;
    const o = (1 - k) / 2;
    const cp: string[] = [];
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (!q.modules[r][c] && !inEye(r, c) && !inAlign(r, c)) cp.push(`M${f(c + o)} ${f(r + o)}h${k}v${k}h-${k}z`);
    clearPath = cp.join("");
  }
  return { ok: true, payload, size: n, version: q.version, level, modulesPath: parts.join(""), eyeFramePath, eyeBallPath, alignPath, hole, knockedOut: knocked, darkModules: darkCount, clearPath };
}

const escAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/**
 * SVG markup for a built QR in module units, plus the viewBox that includes
 * the quiet zone. `print` = solid black (the Brother is 1-bit). `id` must be
 * unique within the final document (gradients).
 */
export function qrArtMarkup(b: Extract<QrArtBuild, { ok: true }>, art: QrArt, opts: { print: boolean; id: string }): { viewBox: string; body: string } {
  const q = art.quiet;
  const n = b.size;
  const viewBox = `${-q} ${-q} ${n + 2 * q} ${n + 2 * q}`;
  const defs: string[] = [];
  let fg = opts.print ? "#000" : art.color.fg;
  const eye = opts.print ? "#000" : art.color.eye;
  if (!opts.print && art.color.gradient !== "none") {
    const gid = `${opts.id}-g`;
    if (art.color.gradient === "linear") {
      const a = (art.color.angle * Math.PI) / 180;
      const x = Math.cos(a) / 2;
      const y = Math.sin(a) / 2;
      defs.push(`<linearGradient id="${gid}" x1="${f(0.5 - x)}" y1="${f(0.5 - y)}" x2="${f(0.5 + x)}" y2="${f(0.5 + y)}"><stop offset="0" stop-color="${art.color.fg}"/><stop offset="1" stop-color="${art.color.fg2}"/></linearGradient>`);
    } else {
      defs.push(`<radialGradient id="${gid}" cx="0.5" cy="0.5" r="0.7"><stop offset="0" stop-color="${art.color.fg}"/><stop offset="1" stop-color="${art.color.fg2}"/></radialGradient>`);
    }
    fg = `url(#${gid})`;
  }
  const out: string[] = [];
  if (defs.length) out.push(`<defs>${defs.join("")}</defs>`);
  const lg = art.logo;
  if (lg.mode === "behind" && lg.src) {
    const w = (lg.sizePct / 100) * n;
    const op = Math.max(0.05, lg.tone / 100);
    out.push(`<image href="${escAttr(lg.src)}" x="${f((n - w) / 2)}" y="${f((n - w) / 2)}" width="${f(w)}" height="${f(w)}" preserveAspectRatio="xMidYMid meet" opacity="${f(op)}"/>`);
  }
  if (b.clearPath) out.push(`<path d="${b.clearPath}" fill="#fff"/>`);
  const halo = art.halo ? ` stroke="#fff" stroke-width="0.28" stroke-linejoin="round" paint-order="stroke"` : "";
  out.push(`<path d="${b.modulesPath}" fill="${fg}"${halo}/>`);
  out.push(`<path d="${b.eyeFramePath}" fill="${eye}"${halo}/>`);
  out.push(`<path d="${b.eyeBallPath}" fill="${eye}"${halo}/>`);
  if (b.alignPath) out.push(`<path d="${b.alignPath}" fill="${eye}"${halo}/>`);
  if (b.hole && lg.src) {
    const h = b.hole;
    const inset = h.w * 0.04;
    out.push(`<image href="${escAttr(lg.src)}" x="${f(h.x + inset)}" y="${f(h.y + inset)}" width="${f(h.w - 2 * inset)}" height="${f(h.w - 2 * inset)}" preserveAspectRatio="xMidYMid meet"/>`);
  }
  return { viewBox, body: out.join("") };
}

/** Standalone transparent SVG of just the QR (for download / use anywhere). */
export function qrArtSvg(art: QrArt, sizePx = 1024, print = false): { ok: true; svg: string; build: Extract<QrArtBuild, { ok: true }> } | { ok: false; error: string } {
  const b = buildQrArt(art);
  if (!b.ok) return b;
  const m = qrArtMarkup(b, art, { print, id: "qr" });
  return { ok: true, build: b, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${sizePx}" height="${sizePx}" viewBox="${m.viewBox}">${m.body}</svg>` };
}

/** Modules across including the quiet zone. */
export function totalModules(size: number, quiet: number): number {
  return size + 2 * quiet;
}

/** Pixel-perfect: the nearest printed width where each module is a whole number of dots. */
export function snapQrSizeIn(sizeIn: number, modulesAcross: number, dpi: number): { sizeIn: number; dotsPerModule: number } {
  const dpm = Math.max(1, Math.round((sizeIn * dpi) / modulesAcross));
  return { sizeIn: (dpm * modulesAcross) / dpi, dotsPerModule: dpm };
}

export type QrArtWarn = { level: "block" | "warn" | "info"; text: string };

/** Plain-English print checks for one QR at a printed width. */
export function qrArtChecks(b: Extract<QrArtBuild, { ok: true }>, art: QrArt, sizeIn: number, dpi: number): QrArtWarn[] {
  const out: QrArtWarn[] = [];
  const across = totalModules(b.size, art.quiet);
  const dpm = (sizeIn * dpi) / across;
  const mil = (sizeIn / across) * 1000;
  if (mil < 10) out.push({ level: "block", text: `Modules are only ${mil.toFixed(1)} mil (${dpm.toFixed(1)} printer dots). Make the QR bigger or the link shorter, phones need at least 10 mil.` });
  else if (mil < 15) out.push({ level: "warn", text: `Modules are ${mil.toFixed(1)} mil. It scans up close; 15 mil or more scans easily.` });
  const fancy = art.module !== "square" && art.module !== "fluid" && art.module !== "vbars" && art.module !== "hbars";
  if (fancy && dpm < 8) out.push({ level: "info", text: `${MODULE_SHAPES.find((m) => m.id === art.module)?.label} need about 8+ printer dots per module to show their shape (now ${dpm.toFixed(1)}). They'll print as blobs, which still scan. Make the QR bigger to see the shapes.` });
  const ink = (MODULE_SHAPES.find((m) => m.id === art.module)?.ink ?? 1) * (art.moduleScale / 100) ** 2;
  if (ink < 0.3) out.push({ level: "warn", text: "Very little ink per module (small shapes). Turn the shape size up a little if the scan check struggles." });
  if (art.quiet < 4) out.push({ level: art.quiet < 2 ? "warn" : "info", text: `Quiet zone is ${art.quiet} modules (the standard is 4). Keep the space round the code clear of text and edges.` });
  if (art.logo.mode === "center" && art.logo.src) {
    const share = b.knockedOut / Math.max(1, b.knockedOut + b.darkModules);
    if (art.logo.sizePct > 24) out.push({ level: "warn", text: `Logo covers ${art.logo.sizePct}% of the width. Above about 22% scans get unreliable; check the scan result.` });
    if (share > 0.2) out.push({ level: "warn", text: `The logo hides ${Math.round(share * 100)}% of the code. Level H can repair about 30%, but less is safer.` });
  }
  if (art.logo.mode === "behind" && art.logo.src) {
    if (art.logo.tone > 40) out.push({ level: "warn", text: `The logo behind the code prints ${art.logo.tone}% dark. 15-35% keeps the dots readable; turn on the white halo too.` });
    if (!art.halo) out.push({ level: "info", text: "Tip: turn on the white halo so each dot stands out from the logo behind it." });
  }
  if (b.payload.length > 120 && /^https?:/i.test(b.payload)) out.push({ level: "info", text: "Long link = small modules. A shorter link prints bigger, easier dots." });
  if (b.version >= 7 && art.logo.mode === "center" && art.logo.src) out.push({ level: "info", text: "Big code (version 7+): the centre alignment mark may sit under the logo. Keep the logo small." });
  return out;
}

// ── Self-tests ─────────────────────────────────────────────────────────────

export function __runQrArtTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (c: boolean, m: string) => {
    if (c) passed++;
    else {
      failed++;
      console.error("FAIL qr-art-core:", m);
    }
  };
  const PATH_RE = /^[MLAQHVZhvz0-9.\-\s]*$/;
  const base = sanitizeQrArt({});
  ok(base.module === "rounded" && base.quiet === 4 && base.logo.mode === "none", "defaults");
  for (const m of MODULE_SHAPES)
    for (const e of EYE_FRAMES)
      for (const bl of EYE_BALLS) {
        if (e.id !== "square" && bl.id !== "square" && m.id !== "square") continue; // cover each option, not the full cube
        const b = buildQrArt({ ...base, module: m.id, eyeFrame: e.id, eyeBall: bl.id });
        ok(b.ok && PATH_RE.test(b.modulesPath) && PATH_RE.test(b.eyeFramePath) && PATH_RE.test(b.eyeBallPath) && b.eyeFramePath.length > 0, `path ${m.id}/${e.id}/${bl.id}`);
      }
  const leaf = potLeaf(0.5, 0.5, 1);
  ok((leaf.match(/M/g) ?? []).length === 8, "pot leaf: 7 leaflets + stem");
  const nums = (leaf.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
  ok(nums.every((v) => v >= -0.05 && v <= 1.05), "pot leaf stays inside its cell");

  const logo = "data:image/png;base64,iVBORw0KGgo=";
  ok(safeDataImage(logo) === logo && safeDataImage("https://x.co/a.png") === null && safeDataImage("data:image/png;base64,<x>") === null, "logo must be a data: image");
  const withLogo = sanitizeQrArt({ ...base, logo: { mode: "center", src: logo, sizePct: 99 } });
  ok(withLogo.logo.sizePct === 30, "centre logo capped at 30%");
  const c = buildQrArt(withLogo);
  ok(c.ok && c.level === "H" && c.knockedOut > 0 && !!c.hole, "centre logo forces H and knocks out modules");
  const noSrc = buildQrArt({ ...withLogo, logo: { ...withLogo.logo, src: null } });
  ok(noSrc.ok && noSrc.level === "Q" && noSrc.knockedOut === 0, "no logo picture = no hole");
  ok(resolveLevel({ level: "L", logo: { ...base.logo, mode: "none" } }) === "L", "manual level kept");
  ok(sanitizeQrArt({ logo: { mode: "behind", sizePct: 10 } }).logo.sizePct === 30, "behind logo min 30%");

  const sq = buildQrArt({ ...base, module: "square", moduleScale: 100 });
  ok(sq.ok && /h\d+v1h-\d+z/.test(sq.modulesPath), "classic squares merge into runs");
  ok(!buildQrArt({ ...base, content: { kind: "url", value: "not a link" } }).ok, "bad link refused");
  ok(!buildQrArt({ ...base, content: { kind: "text", value: "x".repeat(800) }, level: "H" }).ok, "too long refused");

  ok(fillTokens("Ticket {n} {data} {col2} {date}", { n: "007", data: "A|B", date: "1/2/2026" }) === "Ticket 007 A|B B 1/2/2026", "tokens");
  const tok = buildQrArt({ ...base, content: { kind: "url", value: "https://greenwaymarijuana.com/t/{n}" } }, { n: "42" });
  ok(tok.ok && tok.payload.endsWith("/t/42"), "token in QR link");

  if (sq.ok) {
    const m = qrArtMarkup(sq, base, { print: true, id: "a" });
    ok(!/<rect/.test(m.body) && !/fill="#fff"/.test(m.body), "transparent: no background drawn");
    ok(m.viewBox === `-4 -4 ${sq.size + 8} ${sq.size + 8}`, "viewBox includes quiet zone");
    const g = qrArtMarkup(sq, { ...base, color: { ...base.color, gradient: "linear" } }, { print: false, id: "b" });
    ok(g.body.includes("linearGradient") && g.body.includes("url(#b-g)"), "gradient for screen");
    const gp = qrArtMarkup(sq, { ...base, color: { ...base.color, gradient: "linear", fg: "#ff0000" } }, { print: true, id: "c" });
    ok(!gp.body.includes("Gradient") && gp.body.includes('fill="#000"'), "print is solid black");
    const h = qrArtMarkup(sq, { ...base, halo: true }, { print: true, id: "d" });
    ok(h.body.includes('paint-order="stroke"'), "halo outline");
    const across = totalModules(sq.size, 4);
    const snap = snapQrSizeIn(1, across, 300);
    ok(Number.isInteger(snap.dotsPerModule) && Math.abs(snap.sizeIn * 300 - snap.dotsPerModule * across) < 1e-9, "pixel-perfect snap");
    ok(qrArtChecks(sq, base, 0.25, 300).some((w) => w.level === "block"), "tiny QR blocked");
    ok(qrArtChecks(sq, base, 2, 300).filter((w) => w.level !== "info").length === 0, "2 inch classic clean");
    ok(qrArtChecks(sq, { ...base, module: "leaf" }, 0.8, 300).some((w) => w.text.includes("blobs")), "shape detail warning");
    ok(qrArtChecks(sq, { ...base, quiet: 1 }, 2, 300).some((w) => w.text.includes("Quiet zone")), "quiet zone warning");
  }
  const svg = qrArtSvg(base, 512);
  ok(svg.ok && svg.svg.startsWith("<svg") && !svg.svg.includes("<rect"), "standalone transparent svg");
  ok(cornerRect(0, 0, 2, 2, [1, 0, 1, 0]).includes("A1 1 0 0 1") && cornerRect(0, 0, 2, 2, [1, 1, 1, 1], false).includes("0 0 0"), "corner rect winding");
  {
    const px = "data:image/png;base64,iVBORw0KGgo=";
    const bh = buildQrArt(sanitizeQrArt({ ...DEFAULT_QR_ART, logo: { ...DEFAULT_QR_ART.logo, mode: "behind", src: px, sizePct: 80 } }));
    const bn = buildQrArt(DEFAULT_QR_ART);
    ok(bh.ok && bh.clearPath.length > 0 && bn.ok && bn.clearPath === "", "behind logo clears light module centres (and only then)");
    if (bh.ok) ok(qrArtMarkup(bh, sanitizeQrArt({ ...DEFAULT_QR_ART, logo: { ...DEFAULT_QR_ART.logo, mode: "behind", src: px } }), { print: true, id: "t" }).body.indexOf("fill=\"#fff\"") > 0, "clear centres are drawn white over the logo");
  }
  return { passed, failed };
}
