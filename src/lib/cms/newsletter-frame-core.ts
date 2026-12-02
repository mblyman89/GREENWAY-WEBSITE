/**
 * src/lib/cms/newsletter-frame-core.ts
 *
 * D243 E-1 (SOP-22 G-121, Phase E "Email Studio"): the locked brand frame.
 *
 * Owner (D243, verbatim): "I like the idea of having a formatted header and
 * footer and title and logo and such so every newsletter has the same
 * format, with a customized body."
 *
 * One frame for every newsletter, kept in site_settings under
 * `newsletter_brand_frame` and editable only by the owner or an admin
 * (Newsletter → Brand frame). The canvas body stays free; the frame wraps it:
 *
 *   header — logo (Greenway wordmark, or an uploaded logo), the newsletter
 *            title, a tagline, the issue number and the date;
 *   footer — social icons, address, hours, phone, a 21+ badge, an optional
 *            note, the four WAC 314-55-155(7) warnings and the unsubscribe
 *            link (both are ALWAYS printed, whatever the settings say).
 *
 * Three styles: "classic" (centred), "bold" (a colour band) and "minimal"
 * (one clean line). All of it is live HTML text (never a picture), so the
 * warnings, prices and dates stay readable with images turned off.
 *
 * Pure: no I/O. The server loads/saves the frame and works out the issue
 * number (newsletter-frame-server.ts).
 */
import { greenwayBusiness } from "@/content/business";
import { escapeHtml, warningsFooterHtml, warningsFooterText, EMAIL_FONT_PX } from "./newsletter-email-core";
import { isPrintFontId, printFontHref, printFontStack } from "@/lib/printing/print-type-core";
import { customFontParts, customFontStack, isCustomFontId, FONT_FORMATS, CUSTOM_FONT_URL_PREFIX } from "./custom-font-core";

export const FRAME_SETTING_KEY = "newsletter_brand_frame";

export const FRAME_STYLES = ["classic", "bold", "minimal"] as const;
/** D297: "custom" = the owner's own header, built from text boxes on a 600 px canvas. */
export const FRAME_ALL_STYLES = [...FRAME_STYLES, "custom"] as const;
export type FrameStyle = (typeof FRAME_ALL_STYLES)[number];
export const FRAME_STYLE_LABEL: Record<FrameStyle, string> = {
  classic: "Classic: logo centred, gold title, thin rule",
  bold: "Bold: a colour band with the logo and the issue",
  minimal: "Minimal: logo left, date right, one clean line",
  custom: "My design: text boxes you drag, resize and style",
};

/** D297: fonts every inbox has (web fonts do not load in most email apps). */
export const FRAME_FONTS = {
  arial: { label: "Arial", stack: "Arial,Helvetica,sans-serif" },
  helvetica: { label: "Helvetica", stack: "Helvetica,Arial,sans-serif" },
  verdana: { label: "Verdana", stack: "Verdana,Geneva,sans-serif" },
  tahoma: { label: "Tahoma", stack: "Tahoma,Verdana,sans-serif" },
  trebuchet: { label: "Trebuchet", stack: "'Trebuchet MS',Arial,sans-serif" },
  impact: { label: "Impact (bold display)", stack: "Impact,'Arial Black',sans-serif" },
  georgia: { label: "Georgia (serif)", stack: "Georgia,'Times New Roman',serif" },
  times: { label: "Times (serif)", stack: "'Times New Roman',Times,serif" },
  palatino: { label: "Palatino (serif)", stack: "'Palatino Linotype',Palatino,Georgia,serif" },
  courier: { label: "Courier (typewriter)", stack: "'Courier New',Courier,monospace" },
} as const;
export type SafeFont = keyof typeof FRAME_FONTS;
/**
 * D298: a frame font is an inbox-safe key above, a Google library id
 * ("gf:Family+Name", the same 120+ fonts as Print Studio) or one of the
 * owner's uploaded fonts ("custom:<hex>.<ext>"). Library and uploaded fonts
 * show in Apple Mail / iPhone and many apps; Gmail and Outlook fall back to
 * Arial, so the layout still holds.
 */
export type FrameFont = string;
export const SAFE_FONT_KEYS = Object.keys(FRAME_FONTS) as SafeFont[];
export function isSafeFont(v: unknown): v is SafeFont {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(FRAME_FONTS, v);
}
export function frameFontOk(v: unknown): v is string {
  return isSafeFont(v) || isPrintFontId(v) || isCustomFontId(v);
}
/** The CSS font-family for a frame font (single quotes only: it goes inside style="..."). */
export function frameFontStack(id: string): string {
  if (isSafeFont(id)) return FRAME_FONTS[id].stack;
  const s = isPrintFontId(id) ? printFontStack(id) : isCustomFontId(id) ? customFontStack(id) : null;
  return s ? `${s.replace(/"/g, "'")},Arial,sans-serif` : FRAME_FONTS.arial.stack;
}
function pickFont(v: unknown, dflt: string): string {
  return frameFontOk(v) ? v : dflt;
}
/** Weights you can pick (fonts without that weight use their nearest one). */
export const FRAME_WEIGHTS: { w: number; label: string }[] = [
  { w: 100, label: "Thin" },
  { w: 200, label: "Extra light" },
  { w: 300, label: "Light" },
  { w: 400, label: "Regular" },
  { w: 500, label: "Medium" },
  { w: 600, label: "Semi-bold" },
  { w: 700, label: "Bold" },
  { w: 800, label: "Extra bold" },
  { w: 900, label: "Black (heaviest)" },
];

/** Header canvas: always 600 px wide (the email width). */
export const HEADER_W = 600;
export const HEADER_H_MIN = 40;
export const HEADER_H_MAX = 600;
export const BOX_TEXT_MAX = 300;
export const BOX_MAX = 20;
/** Biggest text anywhere in the frame: keeps the 11 px warnings >= 10% of the largest text. */
export const FRAME_TEXT_PX_MAX = 72;

export const FOOTER_H_MAX = 900;
export const LINE_MAX = 20;

/**
 * D297/D298: one box on a custom header or footer canvas (px, top-left).
 *   text = your words; logo = the logo; meta = the issue number and date;
 *   line = a rule (h = its thickness); social = the social icons;
 *   warnings = the four required warnings; legal = business, address, why
 *   they get it and the unsubscribe link. warnings + legal are always in a
 *   custom footer (they can be moved and styled, never removed).
 */
export const BOX_KINDS = ["text", "logo", "meta", "line", "social", "warnings", "legal"] as const;
export type BoxKind = (typeof BOX_KINDS)[number];
export type FrameBox = {
  id: string;
  kind: BoxKind;
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  font: FrameFont;
  /** Text size, px (social: the icon size). */
  size: number;
  /** "" = the look's text colour (white on dark, ink on light). */
  color: string;
  /** 100-900 (400 regular, 700 bold, 900 black). */
  weight: number;
  /** D298: extra thickness, 0-3 px (a same-colour outline that fattens any font). */
  heavy: number;
  italic: boolean;
  upper: boolean;
  align: "left" | "center" | "right";
  /** Space between lines, x100 (e.g. 120 = 1.2). */
  lineHeight: number;
  /** Space between letters, px. */
  letterSpacing: number;
  /** Optional https link for the box. */
  href: string;
  /** Lines only. */
  lineStyle: "solid" | "dashed" | "dotted";
  /** D299: tint behind the words ("" = none) and how strong it is, 0-100 %. */
  fill: string;
  fillPct: number;
  /** D299: border round the box, 0-8 px ("" colour = the text colour). */
  border: number;
  borderColor: string;
  borderStyle: BoxBorderStyle;
  /** D299: rounded corners, px (999 = pill). */
  radius: number;
  /** D299: space between the words and the tint/border, px. */
  pad: number;
  /** D299: dark/coloured outline round each letter, 0-3 px ("" colour = black). */
  stroke: number;
  strokeColor: string;
};
export const BOX_BORDER_STYLES = ["solid", "dashed", "dotted", "double"] as const;
export type BoxBorderStyle = (typeof BOX_BORDER_STYLES)[number];
export const BOX_BORDER_MAX = 8;
export const BOX_PAD_MAX = 40;
/** "Pill" corners (fully round ends). */
export const PILL_RADIUS = 999;
/** @deprecated D297 name. */
export type HeaderBox = FrameBox;

/** D297: a background behind the header or the footer. */
export type FrameBg = {
  /** https picture ("" = none). */
  image: string;
  /** "" = the email card colour. */
  color: string;
  /** Tint over the picture so words stay readable. */
  tint: string;
  /** 0-90 (% strength of the tint). */
  tintPct: number;
};

/** D297: spacing and words for the header (preset styles) and the footer. */
export type FrameHeaderLook = FrameBg & { padTop: number; padBottom: number; gap: number; height: number };
export type FrameFooterLook = FrameBg & {
  /** D298: "standard" = the settings layout; "custom" = your own boxes (footerBoxes). */
  mode: "standard" | "custom";
  /** Custom footer canvas height, px. */
  height: number;
  padTop: number;
  padBottom: number;
  padX: number;
  /** Gap between footer groups (icons, info, badge, note, warnings, legal), px. */
  gap: number;
  /** Space between lines, x100. */
  lineHeight: number;
  font: FrameFont;
  /** Info text size (address/hours/phone/note), 11-16 px. */
  size: number;
  /** Text colour ("" = the look's grey). */
  textColor: string;
  /** Colour of the warnings and the small legal print ("" = grey). */
  fineColor: string;
  align: "center" | "left";
  border: boolean;
  /** Wording overrides ("" = the store's own details). */
  address: string;
  hours: string;
  phone: string;
  businessName: string;
  badgeText: string;
  receivingText: string;
  unsubscribeText: string;
};

export const SOCIAL_KEYS = ["instagram", "facebook", "google", "yelp", "leafly"] as const;
export type SocialKey = (typeof SOCIAL_KEYS)[number];

export const FRAME_TITLE_MAX = 60;
export const FRAME_TAGLINE_MAX = 80;
export const FRAME_NOTE_MAX = 240;
export const FRAME_LOGO_MIN = 120;
export const FRAME_LOGO_MAX = 480;
/** The title is never bigger than this, so the 11 px warnings stay >= 10% of the largest text. */
export const FRAME_TITLE_PX = { classic: 15, bold: 28, minimal: 20 } as const;

export type BrandFrame = {
  version: 1;
  /** Off = the old look (the "Header" section prints the store name). */
  enabled: boolean;
  style: FrameStyle;
  /** "wordmark" = the Greenway wordmark (white on dark, ink on light; D243 E-6: with a dark-mode-safe outline). */
  logo: "wordmark" | "custom" | "none";
  /** Custom logo for dark emails (light artwork). https only. */
  logoUrl: string;
  /** Custom logo for light emails (dark artwork). Empty = use logoUrl. */
  logoUrlLight: string;
  logoWidth: number;
  title: string;
  tagline: string;
  showIssue: boolean;
  /** Added to the counted issue number (e.g. 40 if 40 issues went out before the app). */
  issueOffset: number;
  showDate: boolean;
  /** "" = the theme accent; else a #rrggbb colour for rules, the band and links. */
  accent: string;
  social: Record<SocialKey, boolean>;
  showAddress: boolean;
  showHours: boolean;
  showPhone: boolean;
  showAgeBadge: boolean;
  footerNote: string;
  /** D297 */
  header: FrameHeaderLook;
  boxes: FrameBox[];
  footer: FrameFooterLook;
  /** D298: the custom footer's boxes (used when footer.mode is "custom"). */
  footerBoxes: FrameBox[];
};

/** Issue facts for one newsletter (worked out by the server). */
export type FrameIssue = { number: number | null; date: string };

/** The colours the frame needs (a subset of the canvas ThemeColors). */
export type FrameColors = { bg: string; card: string; border: string; text: string; muted: string; accent: string; gold: string; onAccent: string };

/** What the frame needs from the render options. */
export type FrameRenderOpts = {
  businessName: string;
  address: string;
  siteUrl: string;
  hours: string;
  phone?: string;
  phoneHref?: string;
};

export function defaultFrame(): BrandFrame {
  return {
    version: 1,
    enabled: true,
    style: "classic",
    logo: "wordmark",
    logoUrl: "",
    logoUrlLight: "",
    logoWidth: 280,
    title: "The Greenway Weekly",
    tagline: "Fresh drops, deals and news from Port Orchard",
    showIssue: true,
    issueOffset: 0,
    showDate: true,
    accent: "",
    social: { instagram: true, facebook: true, google: true, yelp: false, leafly: true },
    showAddress: true,
    showHours: true,
    showPhone: true,
    showAgeBadge: true,
    footerNote: "",
    header: { image: "", color: "", tint: "#000000", tintPct: 0, padTop: 28, padBottom: 10, gap: 8, height: 190 },
    boxes: [],
    footerBoxes: [],
    footer: {
      mode: "standard", height: 380,
      image: "", color: "", tint: "#000000", tintPct: 0,
      padTop: 22, padBottom: 26, padX: 28, gap: 10, lineHeight: 150, font: "arial", size: 12, textColor: "", fineColor: "", align: "center", border: true,
      address: "", hours: "", phone: "", businessName: "",
      badgeText: "21+ ONLY",
      receivingText: "You're receiving this because you joined the Greenway loyalty program.",
      unsubscribeText: "Unsubscribe from these emails",
    },
  };
}

export const DEFAULT_RECEIVING = "You're receiving this because you joined the Greenway loyalty program.";
export const DEFAULT_UNSUBSCRIBE = "Unsubscribe from these emails";

/** A fresh box (the editor's "+ Text box", "+ Line" ...). */
export function newBox(kind: BoxKind, id: string, patch: Partial<FrameBox> = {}, maxH = HEADER_H_MAX): FrameBox {
  const base: FrameBox = { id, kind, text: kind === "text" ? "Your words" : "", x: 150, y: 20, w: 300, h: 40, font: "arial", size: 20, color: "", weight: kind === "text" ? 700 : 400, heavy: 0, italic: false, upper: false, align: "center", lineHeight: 120, letterSpacing: 0, href: "", lineStyle: "solid", fill: "", fillPct: 40, border: 0, borderColor: "", borderStyle: "solid", radius: 0, pad: 0, stroke: 0, strokeColor: "" };
  if (kind === "logo") Object.assign(base, { x: 160, w: 280, h: 58 });
  if (kind === "meta") Object.assign(base, { size: 12, h: 20 });
  if (kind === "line") Object.assign(base, { x: 200, w: 200, h: 2 });
  if (kind === "social") Object.assign(base, { x: 0, w: HEADER_W, h: 32, size: 32 });
  if (kind === "warnings") Object.assign(base, { x: 30, w: 540, h: 88, size: 11, lineHeight: 155, color: "#9a9a9a" });
  if (kind === "legal") Object.assign(base, { x: 30, w: 540, h: 54, size: 11, lineHeight: 150, color: "#8a8a8a" });
  return normalizeBox({ ...base, ...patch }, id, maxH)!;
}

/** "My design" starts as a copy of the Classic header, as boxes you can move. */
export function starterBoxes(f: BrandFrame): FrameBox[] {
  const out: FrameBox[] = [];
  let y = 22;
  if (f.logo !== "none") {
    const w = Math.min(f.logoWidth, 400);
    const h = Math.round((w * 149) / 720);
    out.push(newBox("logo", "logo", { x: Math.round((HEADER_W - w) / 2), y, w, h }));
    y += h + 12;
  }
  if (f.title) {
    out.push(newBox("text", "title", { text: f.title, x: 60, y, w: 480, h: 22, size: 15, upper: true, letterSpacing: 3, color: "#ffd700" }));
    y += 26;
  }
  if (f.tagline) {
    out.push(newBox("text", "tagline", { text: f.tagline, x: 60, y, w: 480, h: 20, size: 13, weight: 400, color: "" }));
    y += 24;
  }
  out.push(newBox("meta", "meta", { x: 100, y, w: 400, h: 18 }));
  return out;
}

/** D298: the footer's own design starts as a copy of the standard footer, as boxes. */
export function starterFooterBoxes(f: BrandFrame, o: FrameRenderOpts): FrameBox[] {
  const L = f.footer;
  const out: FrameBox[] = [];
  const mk = (kind: BoxKind, id: string, p: Partial<FrameBox>) => out.push(newBox(kind, id, { font: L.font, ...p }, FOOTER_H_MAX));
  let y = 22;
  if (socialLinks(f, o.siteUrl).length) {
    mk("social", "social", { y, h: 32, size: 32 });
    y += 44;
  }
  const info: string[] = [];
  if (f.showAddress) info.push(L.address || o.address);
  if (f.showHours) info.push(L.hours || o.hours);
  if (f.showPhone && (L.phone || o.phone)) info.push(L.phone || o.phone || "");
  const lh = L.lineHeight / 100;
  if (info.length) {
    const h = Math.ceil(info.length * L.size * lh) + 2;
    mk("text", "info", { text: info.join("\n"), x: 40, y, w: 520, h, size: L.size, weight: 400, lineHeight: L.lineHeight, color: L.textColor });
    y += h + 10;
  }
  if (f.showAgeBadge && L.badgeText) {
    // D299: the same rounded 21+ pill as the standard footer.
    mk("text", "badge", { text: L.badgeText, x: 240, y, w: 120, h: 26, size: 11, weight: 700, letterSpacing: 1, color: f.accent || "#7ed957", border: 1, borderColor: f.accent || "#7ed957", radius: PILL_RADIUS, pad: 4 });
    y += 34;
  }
  if (f.footerNote) {
    const n = f.footerNote.split("\n").length;
    const h = Math.ceil(n * L.size * lh) + 2;
    mk("text", "note", { text: f.footerNote, x: 40, y, w: 520, h, size: L.size, weight: 400, lineHeight: L.lineHeight, color: L.textColor });
    y += h + 10;
  }
  mk("warnings", "warnings", { y, color: L.fineColor || "#9a9a9a" });
  y += 96;
  mk("legal", "legal", { y, color: L.fineColor || "#8a8a8a" });
  return out;
}

/** The footer canvas height that fits the starter boxes. */
export function boxesBottom(boxes: FrameBox[]): number {
  return boxes.reduce((m, b) => Math.max(m, b.y + b.h), 0);
}

function line(v: unknown, max: number): string {
  return typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
}
function bool(v: unknown, dflt: boolean): boolean {
  return typeof v === "boolean" ? v : dflt;
}
function int(v: unknown, lo: number, hi: number, dflt: number): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return dflt;
  return Math.min(hi, Math.max(lo, Math.round(n)));
}

/** https picture links only (email images must be hosted and secure). */
export function frameImageUrl(v: unknown): string {
  const s = line(v, 1000);
  if (!s) return "";
  try {
    const u = new URL(s);
    return u.protocol === "https:" ? u.toString() : "";
  } catch {
    return "";
  }
}

export function safeHex(v: unknown): string {
  const s = line(v, 7).toLowerCase();
  return /^#[0-9a-f]{6}$/.test(s) ? s : "";
}

function pick<T extends string>(v: unknown, list: readonly T[], dflt: T): T {
  return (list as readonly string[]).includes(v as string) ? (v as T) : dflt;
}
/** Multi-line words (keeps line breaks, trims each line). */
function lines(v: unknown, max: number): string {
  return typeof v === "string" ? v.replace(/\r/g, "").split("\n").map((l) => l.replace(/[ \t]+/g, " ").trim()).join("\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, max) : "";
}
function obj(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
}

export function normalizeBox(raw: unknown, fallbackId: string, maxH = HEADER_H_MAX): FrameBox | null {
  const r = obj(raw);
  const kind = pick(r.kind, BOX_KINDS, "text");
  const w = int(r.w, 20, HEADER_W, 300);
  const fine = kind === "warnings" || kind === "legal";
  const h = kind === "line" ? int(r.h, 1, LINE_MAX, 2) : int(r.h, 6, maxH, 40);
  const id = typeof r.id === "string" && /^[a-z0-9_-]{1,40}$/i.test(r.id) ? r.id : fallbackId;
  // D297 boxes stored bold: true/false; D298 stores a weight.
  const weight = Math.round(int(r.weight, 100, 900, r.bold === true ? 700 : 400) / 100) * 100;
  const styled = kind === "text" || kind === "meta" || kind === "warnings" || kind === "legal";
  return {
    id,
    kind,
    text: kind === "text" ? lines(r.text, BOX_TEXT_MAX) : "",
    x: int(r.x, 0, HEADER_W - w, 0),
    y: int(r.y, 0, maxH - h, 0),
    w,
    h,
    font: pickFont(r.font, "arial"),
    // The warnings and the small print never go below the 11 px email minimum.
    size: fine ? int(r.size, EMAIL_FONT_PX.warnings, 16, EMAIL_FONT_PX.warnings) : kind === "social" ? int(r.size, 16, 48, 32) : int(r.size, 8, FRAME_TEXT_PX_MAX, 20),
    color: safeHex(r.color),
    weight,
    heavy: int(r.heavy, 0, 3, 0),
    italic: bool(r.italic, false),
    upper: bool(r.upper, false),
    align: pick(r.align, ["left", "center", "right"] as const, "center"),
    lineHeight: int(r.lineHeight, 80, 300, 120),
    letterSpacing: int(r.letterSpacing, 0, 20, 0),
    href: kind === "text" || kind === "logo" ? frameImageUrl(r.href) : "",
    lineStyle: pick(r.lineStyle, ["solid", "dashed", "dotted"] as const, "solid"),
    ...(styled ? boxLook(r) : { fill: "", fillPct: 40, border: 0, borderColor: "", borderStyle: "solid" as const, radius: 0, pad: 0, stroke: 0, strokeColor: "" }),
  };
}

/** D299: tint, border, corners, padding and letter outline (text-like boxes only). */
function boxLook(r: Record<string, unknown>): Pick<FrameBox, "fill" | "fillPct" | "border" | "borderColor" | "borderStyle" | "radius" | "pad" | "stroke" | "strokeColor"> {
  return {
    fill: safeHex(r.fill),
    fillPct: int(r.fillPct, 0, 100, 40),
    border: int(r.border, 0, BOX_BORDER_MAX, 0),
    borderColor: safeHex(r.borderColor),
    borderStyle: pick(r.borderStyle, BOX_BORDER_STYLES, "solid"),
    radius: int(r.radius, 0, PILL_RADIUS, 0),
    pad: int(r.pad, 0, BOX_PAD_MAX, 0),
    stroke: int(r.stroke, 0, 3, 0),
    strokeColor: safeHex(r.strokeColor),
  };
}

/** D299: does this box draw a tint or a border? */
export function boxHasPlate(b: FrameBox): boolean {
  return (!!b.fill && b.fillPct > 0) || b.border > 0;
}

/** D299: the tint / border / corners / padding as CSS (the canvas uses the same numbers). */
export function boxPlateCss(b: FrameBox, textColor: string): string {
  if (!boxHasPlate(b) && !b.pad) return "";
  const out: string[] = [];
  if (b.fill && b.fillPct > 0) out.push(`background-color:${rgba(b.fill, b.fillPct)}`);
  if (b.border > 0) out.push(`border:${b.border}px ${b.borderStyle} ${b.borderColor || b.color || textColor}`);
  if (b.radius > 0) out.push(`border-radius:${b.radius}px`);
  if (b.pad > 0) out.push(`padding:${b.pad}px ${Math.round(b.pad * 1.5)}px`);
  return out.join(";");
}

/** D299: an outline round each letter (text-shadow ring, works in Apple Mail, Gmail and Outlook.com). */
export function strokeShadow(n: number, color: string): string {
  if (n <= 0) return "";
  const c = color || "#000000";
  const pts: string[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    pts.push(`${(Math.cos(a) * n).toFixed(1)}px ${(Math.sin(a) * n).toFixed(1)}px 0 ${c}`);
  }
  return pts.join(",");
}

function normalizeBoxes(raw: unknown, maxH: number, prefix: string): FrameBox[] {
  const seen = new Set<string>();
  const out: FrameBox[] = [];
  for (const [i, b] of (Array.isArray(raw) ? raw : []).slice(0, BOX_MAX).entries()) {
    const nb = normalizeBox(b, `${prefix}${i + 1}`, maxH);
    if (!nb) continue;
    if (seen.has(nb.id)) nb.id = `${nb.id}-${i + 1}`;
    seen.add(nb.id);
    out.push(nb);
  }
  return out;
}

/** D299: a D298 "21+" starter box saved before outlines existed (no border/radius keys stored). */
function isOldBadge(b: FrameBox, raw: unknown): boolean {
  const r = obj(raw);
  return b.id === "badge" && b.kind === "text" && !("border" in r) && !("radius" in r);
}
/** D299: give that box back the standard footer's rounded pill. */
function pillBadge(b: FrameBox): FrameBox {
  const w = Math.max(b.w, 60);
  return { ...b, border: 1, borderColor: b.color, radius: PILL_RADIUS, pad: 4, w: Math.min(w, 160), x: b.w > 160 ? Math.round(b.x + (b.w - 160) / 2) : b.x, h: Math.max(b.h, 26) };
}

/** A custom footer always holds exactly one warnings box and one legal box. */
export function ensureFooterRequired(boxes: FrameBox[]): FrameBox[] {
  const out: FrameBox[] = [];
  const have = new Set<BoxKind>();
  for (const b of boxes) {
    if (b.kind === "warnings" || b.kind === "legal") {
      if (have.has(b.kind)) continue;
      have.add(b.kind);
    }
    out.push(b);
  }
  let y = boxesBottom(out) + 10;
  for (const k of ["warnings", "legal"] as const) {
    if (have.has(k)) continue;
    const nb = newBox(k, k, { y: Math.min(y, FOOTER_H_MAX - 100) }, FOOTER_H_MAX);
    out.push(nb);
    y = nb.y + nb.h + 8;
  }
  return out;
}

function normalizeBg(r: Record<string, unknown>, d: FrameBg): FrameBg {
  return { image: frameImageUrl(r.image), color: safeHex(r.color), tint: safeHex(r.tint) || d.tint, tintPct: int(r.tintPct, 0, 90, d.tintPct) };
}

/** Anything stored (old, partial, hand-edited) becomes a valid frame. */
export function normalizeFrame(raw: unknown): BrandFrame {
  const d = defaultFrame();
  if (!raw || typeof raw !== "object") return d;
  const r = raw as Record<string, unknown>;
  const s = obj(r.social);
  const hr = obj(r.header);
  const fr = obj(r.footer);
  const dh = d.header;
  const df = d.footer;
  // The warnings and legal boxes belong to the footer only.
  const boxes = normalizeBoxes(r.boxes, HEADER_H_MAX, "b").filter((b) => b.kind !== "warnings" && b.kind !== "legal");
  const fb = normalizeBoxes(r.footerBoxes, FOOTER_H_MAX, "f")
    .filter((b) => b.kind !== "meta")
    .map((b, i) => (isOldBadge(b, (Array.isArray(r.footerBoxes) ? r.footerBoxes : [])[i]) ? pillBadge(b) : b));
  const footerBoxes = fb.length ? ensureFooterRequired(fb) : [];
  const words = (v: unknown, dflt: string, max: number) => (typeof v === "string" ? line(v, max) : dflt);
  const social = {} as Record<SocialKey, boolean>;
  for (const k of SOCIAL_KEYS) social[k] = bool(s[k], d.social[k]);
  const logoUrl = frameImageUrl(r.logoUrl);
  let logo = (["wordmark", "custom", "none"] as const).includes(r.logo as "wordmark") ? (r.logo as BrandFrame["logo"]) : d.logo;
  if (logo === "custom" && !logoUrl) logo = "wordmark";
  return {
    version: 1,
    enabled: bool(r.enabled, d.enabled),
    style: pick(r.style, FRAME_ALL_STYLES, d.style),
    logo,
    logoUrl,
    logoUrlLight: frameImageUrl(r.logoUrlLight),
    logoWidth: int(r.logoWidth, FRAME_LOGO_MIN, FRAME_LOGO_MAX, d.logoWidth),
    title: typeof r.title === "string" ? line(r.title, FRAME_TITLE_MAX) : d.title,
    tagline: typeof r.tagline === "string" ? line(r.tagline, FRAME_TAGLINE_MAX) : d.tagline,
    showIssue: bool(r.showIssue, d.showIssue),
    issueOffset: int(r.issueOffset, 0, 9999, 0),
    showDate: bool(r.showDate, d.showDate),
    accent: safeHex(r.accent),
    social,
    showAddress: bool(r.showAddress, d.showAddress),
    showHours: bool(r.showHours, d.showHours),
    showPhone: bool(r.showPhone, d.showPhone),
    showAgeBadge: bool(r.showAgeBadge, d.showAgeBadge),
    footerNote: typeof r.footerNote === "string" ? lines(r.footerNote, FRAME_NOTE_MAX) : "",
    header: {
      ...normalizeBg(hr, dh),
      padTop: int(hr.padTop, 0, 80, dh.padTop),
      padBottom: int(hr.padBottom, 0, 80, dh.padBottom),
      gap: int(hr.gap, 0, 40, dh.gap),
      height: int(hr.height, HEADER_H_MIN, HEADER_H_MAX, dh.height),
    },
    boxes,
    footerBoxes,
    footer: {
      mode: pick(fr.mode, ["standard", "custom"] as const, df.mode),
      height: int(fr.height, HEADER_H_MIN, FOOTER_H_MAX, df.height),
      ...normalizeBg(fr, df),
      padTop: int(fr.padTop, 0, 120, df.padTop),
      padBottom: int(fr.padBottom, 0, 120, df.padBottom),
      padX: int(fr.padX, 0, 80, df.padX),
      gap: int(fr.gap, 0, 40, df.gap),
      lineHeight: int(fr.lineHeight, 100, 250, df.lineHeight),
      font: pickFont(fr.font, df.font),
      size: int(fr.size, 11, 16, df.size),
      textColor: safeHex(fr.textColor),
      fineColor: safeHex(fr.fineColor),
      align: pick(fr.align, ["center", "left"] as const, df.align),
      border: bool(fr.border, df.border),
      address: words(fr.address, "", 160),
      hours: words(fr.hours, "", 160),
      phone: words(fr.phone, "", 40),
      businessName: words(fr.businessName, "", 80),
      badgeText: words(fr.badgeText, df.badgeText, 30),
      // The reason and the unsubscribe words can be reworded, never removed.
      receivingText: words(fr.receivingText, df.receivingText, 200) || df.receivingText,
      unsubscribeText: words(fr.unsubscribeText, df.unsubscribeText, 60) || df.unsubscribeText,
    },
  };
}

/** "Sunday, June 7, 2026" (Pacific). A bare YYYY-MM-DD is that calendar day. */
export function formatIssueDate(iso: string): string {
  if (!iso) return "";
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(iso);
  const t = Date.parse(dateOnly ? `${iso}T12:00:00Z` : iso);
  if (!Number.isFinite(t)) return "";
  return new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: dateOnly ? "UTC" : "America/Los_Angeles" }).format(new Date(t));
}

/** "Issue 12 · Sunday, June 7, 2026" (either half may be hidden). */
export function issueLine(f: BrandFrame, issue: FrameIssue | null | undefined): string {
  const parts: string[] = [];
  if (f.showIssue && issue?.number != null && issue.number > 0) parts.push(`Issue ${issue.number + f.issueOffset}`);
  if (f.showDate && issue?.date) {
    const d = formatIssueDate(issue.date);
    if (d) parts.push(d);
  }
  return parts.join(" · ");
}

/** The logo for this theme ("" when the frame shows no logo). */
export function frameLogoSrc(f: BrandFrame, theme: "dark" | "light", siteUrl: string): string {
  if (f.logo === "none") return "";
  if (f.logo === "custom" && f.logoUrl) return theme === "light" && f.logoUrlLight ? f.logoUrlLight : f.logoUrl;
  const base = siteUrl.replace(/\/$/, "");
  // D243 E-6: the wordmark carries a thin outline in the other colour, so it
  // still reads when the Gmail app or Outlook forces dark mode (they flip the
  // background but not the picture).
  return `${base}/brand/email/greenway-wordmark-${theme === "light" ? "ink" : "white"}-halo.png`;
}

export function socialLinks(f: BrandFrame, siteUrl: string): { key: SocialKey; label: string; url: string; icon: string }[] {
  const base = siteUrl.replace(/\/$/, "");
  const soc = greenwayBusiness.social as Record<string, { label: string; url: string } | undefined>;
  return SOCIAL_KEYS.filter((k) => f.social[k] && soc[k]?.url).map((k) => ({
    key: k,
    label: soc[k]!.label,
    url: soc[k]!.url,
    icon: `${base}/social/glyph-${k}.png`,
  }));
}

function accentOf(f: BrandFrame, c: FrameColors): string {
  return f.accent || c.accent;
}

/** Black or white text, whichever reads better on this colour. */
export function inkOn(hex: string): "#000000" | "#ffffff" {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return "#000000";
  const lin = (x: string) => {
    const v = parseInt(x, 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const L = 0.2126 * lin(m[1]) + 0.7152 * lin(m[2]) + 0.0722 * lin(m[3]);
  return (L + 0.05) / 0.05 >= 1.05 / (L + 0.05) ? "#000000" : "#ffffff";
}

function logoImg(src: string, width: number, alt: string, align: "center" | "left"): string {
  if (!src) return "";
  return `<img src="${escapeHtml(src)}" width="${width}" alt="${escapeHtml(alt)}" style="display:block;${align === "center" ? "margin:0 auto;" : ""}width:100%;max-width:${width}px;height:auto;border:0;outline:none;text-decoration:none"/>`;
}

function rgba(hex: string, pct: number): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex) ?? ["", "00", "00", "00"];
  return `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${(pct / 100).toFixed(2)})`;
}

/**
 * D297: wrap header/footer content in its background (colour, picture, tint).
 * The picture sits on the outer cell (inline CSS + the old `background`
 * attribute); the tint is a see-through colour on an inner cell, because
 * Gmail drops CSS gradients. `radius` rounds the corners to match the card.
 */
function withBg(b: FrameBg, inner: string, cellStyle: string, radius: string, attrs: string): string {
  const pic = b.image
    ? `background-image:url('${escapeHtml(b.image)}');background-size:cover;background-position:center;background-repeat:no-repeat;`
    : "";
  const col = b.color ? `background-color:${b.color};` : "";
  const round = pic || col ? `border-radius:${radius};` : "";
  const bgAttr = b.image ? ` background="${escapeHtml(b.image)}"` : "";
  if (b.image && b.tintPct > 0) {
    return `<tr><td ${attrs}${bgAttr} style="padding:0;${col}${pic}${round}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="background-color:${rgba(b.tint, b.tintPct)};${round}${cellStyle}">${inner}</td></tr></table></td></tr>`;
  }
  return `<tr><td ${attrs}${bgAttr} style="${col}${pic}${round}${cellStyle}">${inner}</td></tr>`;
}

/**
 * D298: "I want to be able to bold words more". Put **two stars** around words
 * to make just those words heavy (Black weight, plus the extra thickness).
 */
export function starParts(text: string): { t: string; strong: boolean }[] {
  const out: { t: string; strong: boolean }[] = [];
  const re = /\*\*([^*]+)\*\*/g;
  let i = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > i) out.push({ t: text.slice(i, m.index), strong: false });
    out.push({ t: m[1], strong: true });
    i = m.index + m[0].length;
  }
  if (i < text.length) out.push({ t: text.slice(i), strong: false });
  return out;
}
/** The words without the ** marks (text part, plain previews). */
export function plainStars(text: string): string {
  return text.replace(/\*\*([^*]+)\*\*/g, "$1");
}
function boxText(b: FrameBox, color = ""): string {
  const sh = [heavyShadow(Math.max(1, b.heavy), color), strokeShadow(b.stroke, b.strokeColor)].filter(Boolean).join(",");
  return starParts(b.text)
    .map((p) => {
      const h = escapeHtml(p.t).replace(/\n/g, "<br/>");
      return p.strong ? `<strong style="font-weight:900${color ? `;text-shadow:${sh}` : ""}">${h}</strong>` : h;
    })
    .join("");
}

/** D298: "extra thickness" = a same-colour outline (works on any font, even one with a single weight). */
export function heavyShadow(n: number, color: string): string {
  if (n <= 0) return "";
  const d = n * 0.5;
  return [`${d}px 0 0 ${color}`, `-${d}px 0 0 ${color}`, `0 ${d}px 0 ${color}`, `0 -${d}px 0 ${color}`, `${d}px ${d}px 0 ${color}`, `-${d}px -${d}px 0 ${color}`].join(",");
}

/** CSS for one text box (the editor canvas uses the same numbers, so they match). */
export function boxCss(b: FrameBox, textColor: string): string {
  const col = b.color || textColor;
  const sh = [heavyShadow(b.heavy, col), strokeShadow(b.stroke, b.strokeColor)].filter(Boolean).join(",");
  return `margin:0;font-family:${frameFontStack(b.font)};font-size:${b.size}px;line-height:${(b.lineHeight / 100).toFixed(2)};color:${col};font-weight:${b.weight};font-style:${b.italic ? "italic" : "normal"};text-align:${b.align};letter-spacing:${b.letterSpacing}px${b.upper ? ";text-transform:uppercase" : ""}${sh ? `;text-shadow:${sh}` : ""}`;
}

/** D298: the fonts the frame uses, as CSS for the email <head> (\"\" when only inbox-safe fonts). */
export function frameFontIds(f: BrandFrame): string[] {
  const ids = new Set<string>();
  const add = (id: string) => !isSafeFont(id) && frameFontOk(id) && ids.add(id);
  if (f.style === "custom") f.boxes.forEach((b) => add(b.font));
  if (f.footer.mode === "custom") f.footerBoxes.forEach((b) => add(b.font));
  else add(f.footer.font);
  return [...ids];
}
export function frameFontCss(f: BrandFrame, siteUrl: string): string {
  const base = siteUrl.replace(/\/$/, "");
  const imports: string[] = [];
  const faces: string[] = [];
  for (const id of frameFontIds(f)) {
    if (isPrintFontId(id)) {
      const href = printFontHref(id);
      if (href) imports.push(`@import url('${href.replace("display=block", "display=swap")}');`);
    } else {
      const p = customFontParts(id);
      if (p) faces.push(`@font-face{font-family:'gwf-${p.nonce}';src:url('${base}${CUSTOM_FONT_URL_PREFIX}${p.nonce}.${p.ext}') format('${FONT_FORMATS[p.ext].css}');font-weight:100 900;font-display:swap}`);
    }
  }
  return [...imports, ...faces].join("\n");
}

/** What a box needs to draw itself in the email. */
type BoxCtx = { c: FrameColors; f: BrandFrame; o: FrameRenderOpts; logoSrc: string; meta: string; unsubscribeUrl: string };

function socialHtml(f: BrandFrame, o: FrameRenderOpts, size: number, align: "left" | "center" | "right", gap = 6): string {
  const socials = socialLinks(f, o.siteUrl);
  if (!socials.length) return "";
  return `<table role="presentation" align="${align}" cellpadding="0" cellspacing="0" style="margin:${align === "center" ? "0 auto" : align === "right" ? "0 0 0 auto" : "0"}"><tr>${socials.map((s, i) => `<td style="padding:0 ${i === socials.length - 1 ? 0 : gap}px 0 ${i === 0 ? 0 : gap}px"><a href="${escapeHtml(s.url)}" style="text-decoration:none"><img src="${escapeHtml(s.icon)}" width="${size}" height="${size}" alt="${escapeHtml(s.label)}" style="display:block;width:${size}px;height:${size}px;border:0;outline:none"/></a></td>`).join("")}</tr></table>`;
}

function boxHtml(b: FrameBox, x: BoxCtx): string {
  const { c, f, o } = x;
  const L = f.footer;
  let inner = "";
  switch (b.kind) {
    case "logo":
      inner = logoImg(x.logoSrc, b.w, o.businessName, b.align === "left" ? "left" : "center");
      break;
    case "meta":
      inner = x.meta ? `<p style="${boxCss(b, c.muted)}">${escapeHtml(x.meta)}</p>` : "";
      break;
    case "line":
      inner = `<div style="height:0;line-height:0;font-size:0;border-top:${b.h}px ${b.lineStyle} ${b.color || c.muted}">&nbsp;</div>`;
      break;
    case "social":
      inner = socialHtml(f, o, b.size, b.align);
      break;
    case "warnings":
      inner = `<div style="font-family:${frameFontStack(b.font)};font-weight:${b.weight}">${warningsFooterHtml(b.size, { color: b.color || "#9a9a9a", marginTop: 0, lineHeight: b.lineHeight / 100, align: b.align === "right" ? "center" : b.align })}</div>`;
      break;
    case "legal": {
      const col = b.color || "#8a8a8a";
      inner = `<p style="${boxCss(b, col)}">${escapeHtml(L.businessName || o.businessName)} &middot; ${escapeHtml(L.address || o.address)}<br/>${escapeHtml(L.receivingText)}<br/><a data-gw-unsubscribe="1" href="${escapeHtml(x.unsubscribeUrl)}" style="color:${col};text-decoration:underline">${escapeHtml(L.unsubscribeText)}</a></p>`;
      break;
    }
    default:
      inner = b.text ? `<p style="${boxCss(b, c.text)}">${boxText(b, b.color || c.text)}</p>` : "";
  }
  // D299: tint / border / rounded corners sit on a table cell (email apps keep cell backgrounds and borders).
  const plate = inner ? boxPlateCss(b, b.kind === "meta" ? c.muted : b.kind === "legal" ? "#8a8a8a" : b.kind === "warnings" ? "#9a9a9a" : c.text) : "";
  if (plate) inner = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate"><tr><td style="${plate}">${inner}</td></tr></table>`;
  if (inner && b.href && (b.kind === "text" || b.kind === "logo")) inner = `<a href="${escapeHtml(b.href)}" style="text-decoration:none;color:inherit">${inner}</a>`;
  return inner;
}

/**
 * D297/D298: lay boxes out for email. Email apps ignore "position:absolute",
 * so boxes become table rows: boxes that overlap in height share a row, each
 * sits in a cell at its own left edge and top offset. Widths are percentages
 * of 600, so it shrinks on phones the same way.
 */
export function layoutBoxesHtml(list: FrameBox[], height: number, draw: (b: FrameBox) => string): string {
  const boxes = list.slice().sort((a, b) => a.y - b.y || a.x - b.x);
  const rows: { top: number; bottom: number; items: FrameBox[] }[] = [];
  for (const b of boxes) {
    const last = rows[rows.length - 1];
    if (last && b.y < last.bottom) {
      last.items.push(b);
      last.bottom = Math.max(last.bottom, b.y + b.h);
    } else rows.push({ top: b.y, bottom: b.y + b.h, items: [b] });
  }
  const pct = (n: number) => `${((n / HEADER_W) * 100).toFixed(2)}%`;
  const spacer = (h: number) => (h > 0 ? `<tr><td style="height:${h}px;line-height:${h}px;font-size:1px">&nbsp;</td></tr>` : "");
  let out = "";
  let y = 0;
  for (const r of rows) {
    out += spacer(r.top - y);
    let cursor = 0;
    let cells = "";
    for (const b of r.items.slice().sort((a, b2) => a.x - b2.x)) {
      const x = Math.max(b.x, cursor);
      const w = Math.min(b.w, HEADER_W - x);
      if (w < 10) continue;
      if (x > cursor) cells += `<td width="${pct(x - cursor)}" style="font-size:1px;line-height:1px">&nbsp;</td>`;
      cells += `<td width="${pct(w)}" valign="top" style="padding-top:${b.y - r.top}px">${draw(b)}</td>`;
      cursor = x + w;
    }
    if (cursor < HEADER_W) cells += `<td width="${pct(HEADER_W - cursor)}" style="font-size:1px;line-height:1px">&nbsp;</td>`;
    out += `<tr><td style="height:${r.bottom - r.top}px" valign="top"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${cells}</tr></table></td></tr>`;
    y = r.bottom;
  }
  out += spacer(height - y);
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${out}</table>`;
}

/** D297: the custom header's inside. */
export function customHeaderInner(f: BrandFrame, c: FrameColors, theme: "dark" | "light", o: FrameRenderOpts, issue: FrameIssue | null | undefined): string {
  const ctx: BoxCtx = { c, f, o, logoSrc: frameLogoSrc(f.logo === "none" ? { ...f, logo: "wordmark" } : f, theme, o.siteUrl), meta: issueLine(f, issue), unsubscribeUrl: "" };
  return layoutBoxesHtml(f.boxes.length ? f.boxes : starterBoxes(f), f.header.height, (b) => boxHtml(b, ctx));
}

/** The header rows (`<tr>…</tr>`) that open every framed newsletter. */
export function frameHeaderHtml(f: BrandFrame, c: FrameColors, theme: "dark" | "light", o: FrameRenderOpts, issue: FrameIssue | null | undefined): string {
  const accent = accentOf(f, c);
  const meta = issueLine(f, issue);
  const home = o.siteUrl.replace(/\/$/, "") + "/";
  const logoSrc = frameLogoSrc(f, theme, o.siteUrl);
  const nameText = `<p style="margin:0;font-size:${EMAIL_FONT_PX.brand}px;font-weight:bold;color:${accent};letter-spacing:0.5px">${escapeHtml(o.businessName)}</p>`;
  const hl = f.header;
  const g = hl.gap;
  const tag = f.tagline ? `<p style="margin:${Math.max(0, g - 2)}px 0 0;color:${c.muted};font-size:13px;line-height:1.4">${escapeHtml(f.tagline)}</p>` : "";
  const H = 'data-gw-frame="header"';

  if (f.style === "custom") return withBg(hl, customHeaderInner(f, c, theme, o, issue), "padding:0", "16px 16px 0 0", H);

  if (f.style === "bold") {
    const ink = inkOn(accent);
    const logo = logoSrc ? `<a href="${escapeHtml(home)}" style="text-decoration:none">${logoImg(frameLogoSrc(f, ink === "#000000" ? "light" : "dark", o.siteUrl), Math.min(f.logoWidth, 240), o.businessName, "left")}</a>` : `<p style="margin:0;font-size:${EMAIL_FONT_PX.brand}px;font-weight:bold;color:${ink}">${escapeHtml(o.businessName)}</p>`;
    const right = meta ? `<p style="margin:0;color:${ink};font-size:12px;font-weight:bold;text-transform:uppercase;letter-spacing:1px;text-align:right">${escapeHtml(meta)}</p>` : "";
    const title = f.title ? `<h2 style="margin:0;color:${c.text};font-size:${FRAME_TITLE_PX.bold}px;line-height:1.2">${escapeHtml(f.title)}</h2>` : "";
    const band = hl.image ? "" : `background:${accent};`;
    return withBg(hl, `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="${band}border-radius:16px 16px 0 0;padding:${Math.max(12, hl.padTop - 8)}px 28px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td class="gw-col" valign="middle" width="60%">${logo}</td><td class="gw-col" valign="middle" width="40%">${right}</td></tr></table></td></tr>${title || tag ? `<tr><td style="padding:${g * 2 + 4}px 28px ${hl.padBottom}px">${title}${tag}</td></tr>` : ""}</table>`, "padding:0", "16px 16px 0 0", H);
  }

  if (f.style === "minimal") {
    const logo = logoSrc ? `<a href="${escapeHtml(home)}" style="text-decoration:none">${logoImg(logoSrc, Math.min(f.logoWidth, 200), o.businessName, "left")}</a>` : nameText;
    const right = meta ? `<p style="margin:0;color:${c.muted};font-size:12px;text-align:right">${escapeHtml(meta)}</p>` : "";
    const title = f.title ? `<p style="margin:${g + 4}px 0 0;color:${c.text};font-size:${FRAME_TITLE_PX.minimal}px;font-weight:bold;line-height:1.3">${escapeHtml(f.title)}</p>` : "";
    return withBg(hl, `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td class="gw-col" valign="middle" width="55%">${logo}</td><td class="gw-col" valign="middle" width="45%">${right}</td></tr></table>${title}${tag}`, `padding:${hl.padTop}px 28px ${hl.padBottom + 4}px;border-bottom:1px solid ${c.border}`, "16px 16px 0 0", H);
  }

  // classic
  const logo = logoSrc ? `<a href="${escapeHtml(home)}" style="text-decoration:none">${logoImg(logoSrc, f.logoWidth, o.businessName, "center")}</a>` : nameText;
  const title = f.title ? `<p style="margin:${g + 4}px 0 0;color:${c.gold};font-size:${FRAME_TITLE_PX.classic}px;font-weight:bold;text-transform:uppercase;letter-spacing:3px;line-height:1.3">${escapeHtml(f.title)}</p>` : "";
  const metaHtml = meta ? `<p style="margin:${g}px 0 0;color:${c.muted};font-size:12px;letter-spacing:0.5px;line-height:1.4">${escapeHtml(meta)}</p>` : "";
  return withBg(hl, `${logo}${title}${tag}${metaHtml}<div style="margin:${g + 6}px auto 0;width:72px;height:3px;line-height:3px;font-size:1px;background:${accent};border-radius:3px">&nbsp;</div>`, `padding:${hl.padTop}px 28px ${hl.padBottom}px;text-align:center`, "16px 16px 0 0", `${H} align="center"`);
}

/**
 * The footer row. ALWAYS has the four warnings (WAC 314-55-155(7)) and the
 * unsubscribe link, whatever the frame settings are.
 */
export function frameFooterHtml(f: BrandFrame, c: FrameColors, o: FrameRenderOpts, unsubscribeUrl: string): string {
  if (f.footer.mode === "custom") {
    // D298: your own footer. The warnings and the unsubscribe link are always in it.
    const theme = inkOn(c.card) === "#000000" ? "light" : "dark";
    const ctx: BoxCtx = { c, f, o, logoSrc: frameLogoSrc(f.logo === "none" ? { ...f, logo: "wordmark" } : f, theme, o.siteUrl), meta: "", unsubscribeUrl };
    const list = ensureFooterRequired(f.footerBoxes.length ? f.footerBoxes : starterFooterBoxes(f, o));
    const border = f.footer.border ? `border-top:1px solid ${c.border};` : "";
    return withBg(f.footer, layoutBoxesHtml(list, Math.max(f.footer.height, boxesBottom(list)), (b) => boxHtml(b, ctx)), `padding:0;${border}`, "0 0 16px 16px", 'data-gw-footer="fixed" data-gw-frame="footer"');
  }
  const accent = accentOf(f, c);
  const px = EMAIL_FONT_PX.warnings;
  const L = f.footer;
  const g = L.gap;
  const lh = (L.lineHeight / 100).toFixed(2);
  const color = L.textColor || c.muted;
  const fine = L.fineColor || "#8a8a8a";
  const font = frameFontStack(L.font);
  const al = L.align;
  const name = L.businessName || o.businessName;
  const address = L.address || o.address;
  const phone = L.phone || o.phone || "";
  const socials = socialLinks(f, o.siteUrl);
  const tblAlign = al === "center" ? `align="center"` : `align="left"`;
  const tblMargin = al === "center" ? "0 auto" : "0";
  const icons = socials.length
    ? `<table role="presentation" ${tblAlign} cellpadding="0" cellspacing="0" style="margin:${tblMargin}"><tr>${socials.map((s, i) => `<td style="padding:0 ${i === socials.length - 1 && al === "left" ? 0 : 6}px 0 ${al === "left" && i === 0 ? 0 : 6}px"><a href="${escapeHtml(s.url)}" style="text-decoration:none"><img src="${escapeHtml(s.icon)}" width="32" height="32" alt="${escapeHtml(s.label)}" style="display:block;width:32px;height:32px;border:0;outline:none"/></a></td>`).join("")}</tr></table>`
    : "";
  const info: string[] = [];
  if (f.showAddress) info.push(escapeHtml(address));
  if (f.showHours) info.push(escapeHtml(L.hours || o.hours));
  if (f.showPhone && phone) info.push(o.phoneHref ? `<a href="${escapeHtml(o.phoneHref)}" style="color:${color};text-decoration:none">${escapeHtml(phone)}</a>` : escapeHtml(phone));
  const parts: string[] = [];
  if (icons) parts.push(icons);
  if (info.length) parts.push(`<p style="margin:0;color:${color};font-size:${L.size}px;line-height:${lh};text-align:${al}">${info.join("<br/>")}</p>`);
  if (f.showAgeBadge && L.badgeText)
    parts.push(`<table role="presentation" ${tblAlign} cellpadding="0" cellspacing="0" style="margin:${tblMargin}"><tr><td style="border:1px solid ${accent};border-radius:999px;padding:3px 12px;color:${accent};font-size:${px}px;font-weight:bold;letter-spacing:1px">${escapeHtml(L.badgeText)}</td></tr></table>`);
  if (f.footerNote) parts.push(`<p style="margin:0;color:${color};font-size:${L.size}px;line-height:${lh};text-align:${al}">${f.footerNote.split("\n").map(escapeHtml).join("<br/>")}</p>`);
  // Each group sits in its own row so the gap between them is exact.
  const rows = parts.map((p, i) => `<tr><td ${al === "center" ? 'align="center"' : ""} style="padding-top:${i === 0 ? 0 : g}px">${p}</td></tr>`).join("");
  const top = rows ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>` : "";
  const warnings = warningsFooterHtml(px, { color: L.fineColor || "#9a9a9a", marginTop: top ? g + 4 : 0, lineHeight: Math.max(1.3, L.lineHeight / 100), align: al });
  const legal = `<p style="margin:${g}px 0 0;color:${fine};font-size:${px}px;line-height:${lh};text-align:${al}">${escapeHtml(name)} &middot; ${escapeHtml(address)}<br/>${escapeHtml(L.receivingText)}<br/><a data-gw-unsubscribe="1" href="${escapeHtml(unsubscribeUrl)}" style="color:${fine};text-decoration:underline">${escapeHtml(L.unsubscribeText)}</a></p>`;
  const border = L.border ? `border-top:1px solid ${c.border};` : "";
  return withBg(L, `${top}${warnings}${legal}`, `padding:${L.padTop}px ${L.padX}px ${L.padBottom}px;${border}font-family:${font}`, "0 0 16px 16px", 'data-gw-footer="fixed" data-gw-frame="footer"');
}

/** Plain-text header lines. */
export function frameHeaderText(f: BrandFrame, o: FrameRenderOpts, issue: FrameIssue | null | undefined): string[] {
  if (f.style === "custom") {
    const meta = issueLine(f, issue);
    const t = (f.boxes.length ? f.boxes : starterBoxes(f)).slice().sort((a, b) => a.y - b.y || a.x - b.x).flatMap((b) => (b.kind === "text" ? [plainStars(b.text).replace(/\n/g, " ")] : b.kind === "meta" && meta ? [meta] : [])).filter(Boolean);
    return [o.businessName.toUpperCase(), ...t];
  }
  const out = [o.businessName.toUpperCase() + (f.title ? ` | ${f.title}` : "")];
  if (f.tagline) out.push(f.tagline);
  const meta = issueLine(f, issue);
  if (meta) out.push(meta);
  return out;
}

/** Plain-text footer (the warnings and unsubscribe always). */
export function frameFooterText(f: BrandFrame, o: FrameRenderOpts, unsubscribeUrl: string): string[] {
  const out: string[] = [];
  if (f.footer.mode === "custom") {
    const list = ensureFooterRequired(f.footerBoxes.length ? f.footerBoxes : starterFooterBoxes(f, o)).slice().sort((a, b) => a.y - b.y || a.x - b.x);
    const F2 = f.footer;
    for (const b of list) {
      if (b.kind === "text" && b.text) out.push(plainStars(b.text));
      if (b.kind === "social") {
        const s = socialLinks(f, o.siteUrl);
        if (s.length) out.push(s.map((x) => `${x.label}: ${x.url}`).join("\n"));
      }
      if (b.kind === "warnings") out.push(warningsFooterText());
      if (b.kind === "legal") out.push(`${F2.businessName || o.businessName} | ${F2.address || o.address}`, F2.receivingText, `Unsubscribe: ${unsubscribeUrl}`);
    }
    return out;
  }
  const info: string[] = [];
  const L = f.footer;
  if (f.showAddress) info.push(L.address || o.address);
  if (f.showHours) info.push(L.hours || o.hours);
  if (f.showPhone && (L.phone || o.phone)) info.push(L.phone || o.phone || "");
  if (info.length) out.push(info.join(" | "));
  const socials = socialLinks(f, o.siteUrl);
  if (socials.length) out.push(socials.map((s) => `${s.label}: ${s.url}`).join("\n"));
  if (f.showAgeBadge && L.badgeText) out.push(L.badgeText);
  if (f.footerNote) out.push(f.footerNote);
  out.push(warningsFooterText(), `${L.businessName || o.businessName} | ${L.address || o.address}`, L.receivingText, `Unsubscribe: ${unsubscribeUrl}`);
  return out;
}

/** What changed between two frames (for the audit log). */
export function frameDiff(a: BrandFrame, b: BrandFrame): string[] {
  const out: string[] = [];
  for (const k of Object.keys(b) as (keyof BrandFrame)[]) {
    if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) out.push(k);
  }
  return out;
}

// ── Self-tests ─────────────────────────────────────────────────────────────

export function __runNewsletterFrameCoreTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (name: string, cond: boolean) => {
    if (cond) passed++;
    else {
      failed++;
      console.log(`FAIL newsletter-frame-core: ${name}`);
    }
  };
  const c: FrameColors = { bg: "#000000", card: "#0f0f0f", border: "#1f1f1f", text: "#ffffff", muted: "#b8b8b8", accent: "#7ed957", gold: "#ffd700", onAccent: "#000000" };
  const o: FrameRenderOpts = { businessName: "Greenway Marijuana", address: "4851 Geiger Rd SE, Port Orchard, WA 98367", siteUrl: "https://www.greenwaymarijuana.com", hours: "Open daily, 8:00 am to 11:00 pm", phone: "360-BUY-WEED", phoneHref: "tel:+13604436988" };
  const unsub = "https://www.greenwaymarijuana.com/unsubscribe?token=x";
  const d = defaultFrame();

  // Defaults and normalising
  ok("default enabled", d.enabled === true && d.style === "classic" && d.logo === "wordmark");
  ok("normalize null -> default", JSON.stringify(normalizeFrame(null)) === JSON.stringify(d));
  ok("normalize junk style", normalizeFrame({ style: "neon" }).style === "classic");
  ok("normalize keeps bold", normalizeFrame({ style: "bold" }).style === "bold");
  ok("logo width clamps low", normalizeFrame({ logoWidth: 10 }).logoWidth === FRAME_LOGO_MIN);
  ok("logo width clamps high", normalizeFrame({ logoWidth: 9000 }).logoWidth === FRAME_LOGO_MAX);
  ok("custom logo needs a url", normalizeFrame({ logo: "custom", logoUrl: "" }).logo === "wordmark");
  ok("custom logo http refused", normalizeFrame({ logo: "custom", logoUrl: "http://x.com/a.png" }).logo === "wordmark");
  ok("custom logo https kept", normalizeFrame({ logo: "custom", logoUrl: "https://x.com/a.png" }).logo === "custom");
  ok("data: logo refused", frameImageUrl("data:image/png;base64,AAAA") === "");
  ok("title capped", normalizeFrame({ title: "x".repeat(200) }).title.length === FRAME_TITLE_MAX);
  ok("empty title allowed", normalizeFrame({ title: "" }).title === "");
  ok("accent hex ok", normalizeFrame({ accent: "#FFAA00" }).accent === "#ffaa00");
  ok("accent junk dropped", normalizeFrame({ accent: "red;background:url(x)" }).accent === "");
  ok("social defaults", normalizeFrame({ social: { yelp: true } }).social.yelp === true && normalizeFrame({ social: { yelp: true } }).social.instagram === true);
  ok("issue offset clamps", normalizeFrame({ issueOffset: -5 }).issueOffset === 0);

  // Dates and issue line
  ok("date-only stays that day", formatIssueDate("2026-06-07") === "Sunday, June 7, 2026");
  ok("date bad -> empty", formatIssueDate("nope") === "");
  ok("issue line both", issueLine(d, { number: 12, date: "2026-06-07" }) === "Issue 12 · Sunday, June 7, 2026");
  ok("issue line offset", issueLine({ ...d, issueOffset: 40 }, { number: 2, date: "" }) === "Issue 42");
  ok("issue hidden", issueLine({ ...d, showIssue: false }, { number: 2, date: "2026-06-07" }) === "Sunday, June 7, 2026");
  ok("issue none", issueLine({ ...d, showIssue: false, showDate: false }, { number: 2, date: "2026-06-07" }) === "");

  // Logos
  ok("wordmark dark = white", frameLogoSrc(d, "dark", o.siteUrl).endsWith("/brand/email/greenway-wordmark-white-halo.png"));
  ok("wordmark light = ink", frameLogoSrc(d, "light", o.siteUrl).endsWith("/brand/email/greenway-wordmark-ink-halo.png"));
  ok("custom light fallback", frameLogoSrc(normalizeFrame({ logo: "custom", logoUrl: "https://x.com/a.png" }), "light", o.siteUrl) === "https://x.com/a.png");
  ok("custom light own", frameLogoSrc(normalizeFrame({ logo: "custom", logoUrl: "https://x.com/a.png", logoUrlLight: "https://x.com/b.png" }), "light", o.siteUrl) === "https://x.com/b.png");
  ok("no logo", frameLogoSrc({ ...d, logo: "none" }, "dark", o.siteUrl) === "");

  // Ink contrast
  ok("ink on green = black", inkOn("#7ed957") === "#000000");
  ok("ink on navy = white", inkOn("#102040") === "#ffffff");

  // Header styles
  for (const s of FRAME_STYLES) {
    const h = frameHeaderHtml({ ...d, style: s }, c, "dark", o, { number: 3, date: "2026-06-07" });
    ok(`header ${s} marked`, h.includes('data-gw-frame="header"'));
    ok(`header ${s} has title`, h.includes("The Greenway Weekly"));
    ok(`header ${s} has issue`, h.includes("Issue 3"));
    ok(`header ${s} has logo`, h.includes("greenway-wordmark-"));
    ok(`header ${s} https only`, !/src="http:/.test(h));
  }
  ok("header no-logo shows name", frameHeaderHtml({ ...d, logo: "none" }, c, "dark", o, null).includes("Greenway Marijuana</p>"));
  ok("header escapes", frameHeaderHtml({ ...d, title: "<b>x</b>" }, c, "dark", o, null).includes("&lt;b&gt;x&lt;/b&gt;"));
  ok("bold uses accent band", frameHeaderHtml({ ...d, style: "bold", accent: "#ff8800" }, c, "dark", o, null).includes("background:#ff8800"));
  ok("bold on light accent picks ink logo", frameHeaderHtml({ ...d, style: "bold" }, c, "dark", o, null).includes("greenway-wordmark-ink-halo.png"));

  // Footer always compliant
  const allOff = normalizeFrame({ showAddress: false, showHours: false, showPhone: false, showAgeBadge: false, social: { instagram: false, facebook: false, google: false, yelp: false, leafly: false } });
  for (const [name, f] of [["default", d], ["all off", allOff]] as const) {
    const ft = frameFooterHtml(f, c, o, unsub);
    ok(`footer ${name} warnings`, ft.includes('data-gw-warnings="wac-314-55-155-7"') && ft.includes("Keep out of the reach of children."));
    ok(`footer ${name} unsubscribe`, ft.includes(`data-gw-unsubscribe="1" href="${unsub}"`));
    ok(`footer ${name} fixed marker`, ft.includes('data-gw-footer="fixed"'));
  }
  const ft = frameFooterHtml(d, c, o, unsub);
  ok("footer socials", ft.includes("/social/glyph-instagram.png") && ft.includes("/social/glyph-leafly.png") && !ft.includes("glyph-yelp"));
  ok("footer 21+", ft.includes("21+ ONLY"));
  ok("footer phone link", ft.includes('href="tel:+13604436988"'));
  ok("footer hours", ft.includes("8:00 am to 11:00 pm"));
  ok("footer all off no badge", !frameFooterHtml(allOff, c, o, unsub).includes("21+ ONLY"));
  ok("footer note escaped", frameFooterHtml({ ...d, footerNote: "Hi <there>" }, c, o, unsub).includes("Hi &lt;there&gt;"));

  // Text parts
  const ht = frameHeaderText(d, o, { number: 5, date: "2026-06-07" });
  ok("text header", ht[0] === "GREENWAY MARIJUANA | The Greenway Weekly" && ht.includes("Issue 5 · Sunday, June 7, 2026"));
  const tt = frameFooterText(allOff, o, unsub).join("\n");
  ok("text footer warnings", tt.includes("Keep out of the reach of children.") && tt.includes(`Unsubscribe: ${unsub}`));

  // D297: custom header, backgrounds, spacing, footer wording
  const cu = normalizeFrame({ style: "custom", boxes: [{ id: "a", kind: "text", text: "Hello\n<World>", x: 10, y: 10, w: 200, h: 60, size: 999, font: "comic", color: "#FF0000" }, { id: "a", kind: "meta", x: 300, y: 20, w: 280, h: 20 }, { kind: "logo", x: 900, y: 100, w: 280, h: 58 }] });
  ok("custom kept", cu.style === "custom" && cu.boxes.length === 3);
  ok("box size capped", cu.boxes[0].size === FRAME_TEXT_PX_MAX && cu.boxes[0].font === "arial" && cu.boxes[0].color === "#ff0000");
  ok("box ids unique", new Set(cu.boxes.map((b) => b.id)).size === 3);
  ok("box x clamps inside 600", cu.boxes[2].x === HEADER_W - 280);
  ok("box keeps line breaks", cu.boxes[0].text === "Hello\n<World>");
  const ch = frameHeaderHtml(cu, c, "dark", o, { number: 3, date: "2026-06-07" });
  ok("custom header marked", ch.includes('data-gw-frame="header"'));
  ok("custom header escapes + breaks", ch.includes("Hello<br/>&lt;World&gt;"));
  ok("custom header meta", ch.includes("Issue 3"));
  ok("custom header logo", ch.includes("greenway-wordmark-white-halo.png"));
  ok("custom header no absolute", !ch.includes("position:absolute"));
  ok("custom overlap shares a row", ch.split("Issue 3")[0].includes("Hello<br/>"));
  ok("custom no boxes = starter", frameHeaderHtml(normalizeFrame({ style: "custom" }), c, "dark", o, { number: 3, date: "" }).includes("The Greenway Weekly"));
  ok("starter boxes", starterBoxes(d).map((b) => b.kind).join() === "logo,text,text,meta");
  ok("custom text part", frameHeaderText(cu, o, { number: 3, date: "" }).includes("Hello <World>"));
  const bg = normalizeFrame({ header: { image: "https://x.com/h.jpg", tintPct: 40, tint: "#112233", padTop: 999 }, footer: { image: "http://x.com/f.jpg", color: "#101010" } });
  ok("bg https only", bg.header.image === "https://x.com/h.jpg" && bg.footer.image === "");
  ok("pad clamps", bg.header.padTop === 80);
  const bh = frameHeaderHtml(bg, c, "dark", o, null);
  ok("header bg picture", bh.includes("background-image:url('https://x.com/h.jpg')") && bh.includes('background="https://x.com/h.jpg"'));
  ok("header tint", bh.includes("rgba(17,34,51,0.40)"));
  ok("footer bg colour", frameFooterHtml(bg, c, o, unsub).includes("background-color:#101010"));
  const fw = normalizeFrame({ footer: { address: "1 Main St", receivingText: "", unsubscribeText: "Stop", badgeText: "ADULTS 21+", lineHeight: 120, gap: 4, align: "left", border: false } });
  ok("reason can't be blank", fw.footer.receivingText === DEFAULT_RECEIVING);
  const fh = frameFooterHtml(fw, c, o, unsub);
  ok("footer own address", fh.includes("1 Main St") && !fh.includes("4851 Geiger"));
  ok("footer own words", fh.includes(">Stop</a>") && fh.includes("ADULTS 21+") && fh.includes(`data-gw-unsubscribe="1" href="${unsub}"`));
  ok("footer line height", fh.includes("line-height:1.20"));
  ok("footer left + no border", fh.includes("text-align:left") && !fh.includes("border-top:1px"));
  ok("footer still warns", fh.includes('data-gw-warnings="wac-314-55-155-7"'));
  ok("footer note keeps breaks", frameFooterHtml({ ...d, footerNote: "a\nb" }, c, o, unsub).includes("a<br/>b"));

  // D298: weights, heavy, fonts, line object, custom footer
  const wb = normalizeFrame({ style: "custom", boxes: [{ id: "o", kind: "text", text: "Old", bold: true }, { id: "w", kind: "text", text: "W", weight: 860, heavy: 9, font: "gf:Bebas+Neue" }, { id: "l", kind: "line", y: 120, h: 99, lineStyle: "dashed", color: "#00ff00" }, { id: "x", kind: "warnings" }] });
  ok("old bold -> 700", wb.boxes[0].weight === 700);
  ok("weight rounds + heavy caps", wb.boxes[1].weight === 900 && wb.boxes[1].heavy === 3);
  ok("library font kept", wb.boxes[1].font === "gf:Bebas+Neue" && frameFontStack("gf:Bebas+Neue").includes("Arial"));
  ok("line thickness caps", wb.boxes[2].kind === "line" && wb.boxes[2].h === LINE_MAX && wb.boxes[2].lineStyle === "dashed");
  ok("header drops warnings box", !wb.boxes.some((b) => b.kind === "warnings"));
  const wh = frameHeaderHtml(wb, c, "dark", o, null);
  ok("weight in html", wh.includes("font-weight:900") && wh.includes("text-shadow"));
  ok("line in html", wh.includes("border-top:20px dashed #00ff00"));
  ok("font css import", frameFontCss(wb, o.siteUrl).includes("fonts.googleapis.com") && frameFontCss(d, o.siteUrl) === "");
  const cf = normalizeFrame({ footer: { mode: "custom", height: 300 }, footerBoxes: [{ id: "t", kind: "text", text: "Hi there", y: 0, h: 30 }] });
  ok("custom footer re-adds required", cf.footerBoxes.filter((b) => b.kind === "warnings").length === 1 && cf.footerBoxes.filter((b) => b.kind === "legal").length === 1);
  const cfh = frameFooterHtml(cf, c, o, unsub);
  ok("custom footer warns + unsub", cfh.includes('data-gw-warnings="wac-314-55-155-7"') && cfh.includes(`data-gw-unsubscribe="1" href="${unsub}"`) && cfh.includes('data-gw-footer="fixed"') && cfh.includes("Hi there"));
  ok("custom footer empty = starter", frameFooterHtml(normalizeFrame({ footer: { mode: "custom" } }), c, o, unsub).includes('data-gw-warnings="wac-314-55-155-7"'));
  ok("custom footer text part", frameFooterText(cf, o, unsub).join(" ").includes("Hi there"));
  const st = frameHeaderHtml(normalizeFrame({ style: "custom", boxes: [{ id: "s", kind: "text", text: "Big **SALE** now" }] }), c, "dark", o, null);
  ok("stars make heavy words", st.includes('<strong style="font-weight:900') && st.includes(">SALE</strong>") && !st.includes("**"));
  ok("stars gone from text part", frameHeaderText(normalizeFrame({ style: "custom", boxes: [{ id: "s", kind: "text", text: "Big **SALE**" }] }), o, null).includes("Big SALE"));
  ok("warnings size floor", normalizeFrame({ footer: { mode: "custom" }, footerBoxes: [{ id: "w", kind: "warnings", size: 4 }] }).footerBoxes.find((b) => b.kind === "warnings")!.size === 11);

  // D299: tint, outline, pill, letter outline
  const pb = normalizeFrame({ style: "custom", boxes: [{ id: "p", kind: "text", text: "Tinted", fill: "#000000", fillPct: 150, border: 20, borderColor: "#7ED957", borderStyle: "double", radius: 5000, pad: 99, stroke: 9, strokeColor: "#112233" }, { id: "q", kind: "line", y: 120, fill: "#ffffff", border: 3 }, { id: "r", kind: "text", text: "Plain", y: 200, borderStyle: "wavy" }] });
  const p0 = pb.boxes[0];
  ok("look clamps", p0.fill === "#000000" && p0.fillPct === 100 && p0.border === BOX_BORDER_MAX && p0.radius === PILL_RADIUS && p0.pad === BOX_PAD_MAX && p0.stroke === 3 && p0.borderStyle === "double");
  ok("look colours lower", p0.borderColor === "#7ed957" && p0.strokeColor === "#112233");
  ok("line has no plate", pb.boxes[1].fill === "" && pb.boxes[1].border === 0);
  ok("bad border style -> solid", pb.boxes[2].borderStyle === "solid" && !boxHasPlate(pb.boxes[2]));
  const ph = frameHeaderHtml(pb, c, "dark", o, null);
  ok("tint in html", ph.includes("background-color:rgba(0,0,0,1.00)"));
  ok("border + pill in html", ph.includes("border:8px double #7ed957") && ph.includes("border-radius:999px") && ph.includes("padding:40px 60px"));
  ok("letter outline in html", ph.includes("3.0px 0.0px 0 #112233"));
  ok("plain box no plate", !frameHeaderHtml(normalizeFrame({ style: "custom", boxes: [{ id: "r", kind: "text", text: "Plain" }] }), c, "dark", o, null).includes("border-collapse:separate"));
  ok("border colour falls back to text colour", boxPlateCss(normalizeBox({ kind: "text", border: 2 }, "z")!, "#abcdef").includes("2px solid #abcdef"));
  const sf = normalizeFrame({ footer: { mode: "custom" }, showAgeBadge: true });
  const badge = starterFooterBoxes(sf, o).find((b) => b.id === "badge");
  ok("starter 21+ pill", !!badge && badge.radius === PILL_RADIUS && badge.border === 1 && badge.borderColor === (sf.accent || "#7ed957"));
  const old = normalizeFrame({ footer: { mode: "custom" }, footerBoxes: [{ id: "badge", kind: "text", text: "21+ ONLY", x: 200, w: 200, h: 16, color: "#7ed957" }] }).footerBoxes.find((b) => b.id === "badge")!;
  ok("saved D298 badge gets pill back", old.radius === PILL_RADIUS && old.border === 1 && old.borderColor === "#7ed957" && old.w === 160 && old.x === 220);
  const kept = normalizeFrame({ footer: { mode: "custom" }, footerBoxes: [{ id: "badge", kind: "text", text: "21+", border: 0, radius: 0 }] }).footerBoxes.find((b) => b.id === "badge")!;
  ok("badge outline turned off stays off", kept.border === 0 && kept.radius === 0);
  ok("starter pill in footer html", frameFooterHtml(sf, c, o, unsub).includes("border-radius:999px"));

  // Diff
  ok("diff lists keys", frameDiff(d, { ...d, style: "bold", title: "X" }).join(",") === "style,title");
  ok("diff none", frameDiff(d, normalizeFrame(d)).length === 0);

  return { passed, failed };
}
