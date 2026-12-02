/**
 * src/lib/cms/newsletter-canvas-core.ts
 *
 * D238 N-8a (SOP-22 G-118, F-22-8, Q-22-5 (a)): the in-app newsletter canvas.
 *
 * Pure (no I/O). It holds:
 *   - the block model (header, headline, text, image/GIF, button, QR,
 *     cards for fresh drops / new vendor / deals / from the blog / culture
 *     pick, review, hours, divider, spacer) and `normalizeCanvas`, which
 *     cleans anything a browser sends back;
 *   - `renderCanvasEmail`, the email-safe HTML (tables + inline styles, no
 *     scripts, hosted images only) with the preheader and the FIXED footer:
 *     the four warnings (WAC 314-55-155(7)) and the unsubscribe link are
 *     always added by the renderer and cannot be removed by a block;
 *   - `canvasPlainText`, the plain-text part sent with the HTML;
 *   - `checkCanvas`, the send-readiness check: Gmail clips HTML over 102 KB,
 *     images must be hosted (https, no data: URIs, no attachments), heavy
 *     images must be compressed, warnings and unsubscribe must be present;
 *   - `planEmailCompress`, the plan the server follows with sharp.
 *
 * Owner (verbatim, 2026-11-12): "It will also need a way to make sure it can
 * be sent without issues, a checks process to make sure it's not too big to
 * send or a way to compress it if needed."
 */
import {
  escapeHtml,
  hasAllWarnings,
  largestFontPx,
  warningsFooterHtml,
  warningsFooterText,
  warningsSizeOk,
  EMAIL_FONT_PX,
} from "./newsletter-email-core";
import type { ThisWeekFeed } from "./this-week-feed-core";
import { defaultFrame, frameFontCss, frameFooterHtml, frameFooterText, frameHeaderHtml, frameHeaderText, type BrandFrame, type FrameIssue } from "./newsletter-frame-core";
import { countdownImageUrl, formatEndsAt, pollContent, POLL_MAX_OPTIONS, POLL_MIN_OPTIONS, COUNTDOWN_W } from "./newsletter-motion-core";
import { EMAIL_COLUMN_PX, cleanDesignFields, designDisplayWidth, designImageHtml, designIssues, designStale, emailHeightOf, productRowsHtml, productRowsText, type DesignSectionFields } from "./newsletter-design-core";
import { cleanColumns, cleanOverlay, columnsHtml, columnsIssues, columnsText, columnWidth, overlayHtml, overlayIssues, overlayText, TEMPLATE_PLACEHOLDER, type ColumnsFields, type OverlayFields } from "./newsletter-layout-core";
import { cleanSectionStyle, styleContrastIssue, styledColors, wrapStyled, type SectionStyle } from "./newsletter-style-core";
import { applyMergeTags, mergeTagIssues, readabilityIssues } from "./newsletter-polish-core";

// ── Limits ────────────────────────────────────────────────────────────────

/** Gmail clips a message whose HTML is over 102 KB ("[Message clipped]"). */
export const GMAIL_CLIP_BYTES = 102 * 1024;
/** Stay under this so per-recipient links never push it over the clip. */
export const SAFE_HTML_BYTES = 90 * 1024;
/** An image over this must be compressed before sending. */
export const IMAGE_BLOCK_BYTES = 1_000_000;
/** An image over this gets a heads-up (slow on phones). */
export const IMAGE_WARN_BYTES = 300_000;
/** A moving GIF over this must be compressed. */
export const GIF_BLOCK_BYTES = 3_000_000;
/** A moving GIF over this gets a heads-up. */
export const GIF_WARN_BYTES = 1_000_000;
/** All images together over this get a heads-up. */
export const TOTAL_IMAGES_WARN_BYTES = 3_000_000;
/** Widest image the email ever shows (600 px column, 2x for sharp screens). */
export const EMAIL_MAX_IMAGE_WIDTH = 1200;
export const CANVAS_MAX_BLOCKS = 60;
export const CANVAS_MAX_CARDS = 12;
export const SUBJECT_MAX = 150;
export const SUBJECT_IDEAL = 60;
export const PREHEADER_MAX = 150;
/** The site_settings key that holds a newsletter's canvas. */
export function canvasSettingKey(postId: string): string {
  return `newsletter_canvas:${postId}`;
}

// ── Model ─────────────────────────────────────────────────────────────────

export type CanvasTheme = "dark" | "light";
export type CardKind = "drops" | "vendor" | "deals" | "blog" | "culture" | "custom";
export const CARD_KIND_LABEL: Record<CardKind, string> = {
  drops: "Fresh drops",
  vendor: "New vendor",
  deals: "Deals",
  blog: "From the blog",
  culture: "Culture pick",
  custom: "Cards",
};
export type CanvasCard = { title: string; text: string; imageUrl: string; imageAlt: string; href: string; cta: string };

export type CanvasBlock = CanvasBlockBase & {
  /** D243 E-3: optional section look (background, words colour, padding, corners). */
  style?: SectionStyle;
};
type CanvasBlockBase =
  | { id: string; type: "header"; tagline: string }
  | { id: string; type: "headline"; text: string; sub: string; size: number }
  | { id: string; type: "text"; text: string; align: "left" | "center" }
  | { id: string; type: "image"; src: string; alt: string; href: string; width: number; caption: string }
  | { id: string; type: "button"; label: string; href: string; color: "accent" | "gold" | "white" }
  | { id: string; type: "qr"; url: string; src: string; caption: string; size: number }
  | { id: string; type: "cards"; kind: CardKind; heading: string; columns: 1 | 2; cards: CanvasCard[] }
  | { id: string; type: "review"; quote: string; name: string; href: string }
  | { id: string; type: "hours"; note: string }
  | { id: string; type: "divider" }
  | { id: string; type: "spacer"; height: number }
  /** N-8c: a live countdown GIF (drawn by our server when the email is opened). */
  | { id: string; type: "countdown"; endsAt: string; label: string; href: string }
  /** N-8c: a one-tap poll; each answer is a tracked link, so a tap is a vote. */
  | { id: string; type: "poll"; question: string; options: string[]; href: string }
  /** D243 E-2: a Banner Studio design, sent as a hosted picture (+ live timer and product rows). */
  | ({ id: string; type: "design" } & DesignSectionFields)
  /** D243 E-3: 2 or 3 columns side by side (stack on phones). */
  | ({ id: string; type: "columns" } & ColumnsFields)
  /** D243 E-3: words and a button over a picture. */
  | ({ id: string; type: "overlay" } & OverlayFields);

export type CanvasBlockType = CanvasBlock["type"];
export const BLOCK_TYPES: readonly CanvasBlockType[] = [
  "header", "headline", "text", "design", "overlay", "columns", "image", "button", "qr", "cards", "review", "hours", "divider", "spacer", "countdown", "poll",
];
export const BLOCK_LABEL: Record<CanvasBlockType, string> = {
  header: "Header",
  headline: "Headline",
  text: "Text",
  image: "Image or moving GIF",
  button: "Button",
  qr: "QR code",
  cards: "Cards (drops, vendor, deals, blog, culture)",
  review: "Review",
  hours: "Hours",
  divider: "Divider",
  spacer: "Spacer",
  countdown: "Live countdown (moving)",
  poll: "One-tap poll",
  design: "Design section (Banner Studio)",
  columns: "Columns (2 or 3)",
  overlay: "Picture with words over it",
};

export type CanvasDoc = {
  version: 1;
  subject: string;
  preheader: string;
  theme: CanvasTheme;
  /** Send this canvas as the email (instead of the PDF announcement). */
  useForEmail: boolean;
  blocks: CanvasBlock[];
};

export type ThemeColors = { bg: string; card: string; border: string; text: string; muted: string; accent: string; gold: string; onAccent: string };
export const THEMES: Record<CanvasTheme, ThemeColors> = {
  dark: { bg: "#000000", card: "#0f0f0f", border: "#1f1f1f", text: "#ffffff", muted: "#b8b8b8", accent: "#7ed957", gold: "#ffd700", onAccent: "#000000" },
  light: { bg: "#f2f2f2", card: "#ffffff", border: "#e3e3e3", text: "#111111", muted: "#4a4a4a", accent: "#2f7d16", gold: "#8a6d00", onAccent: "#ffffff" },
};

/** Font sizes inside the canvas. The footer warnings must be >= 10% of the largest. */
export const CANVAS_FONT_PX = { min: 12, headlineMin: 18, headlineMax: 40, text: 15, card: 14, small: 12 } as const;

// ── Cleaning ──────────────────────────────────────────────────────────────

function str(v: unknown, max: number): string {
  return typeof v === "string" ? v.replace(/\r\n?/g, "\n").slice(0, max) : "";
}
function line(v: unknown, max: number): string {
  return str(v, max * 2).replace(/\s+/g, " ").trim().slice(0, max);
}
function num(v: unknown, lo: number, hi: number, dflt: number): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return dflt;
  return Math.min(hi, Math.max(lo, Math.round(n)));
}
function pick<T extends string>(v: unknown, allowed: readonly T[], dflt: T): T {
  return (allowed as readonly string[]).includes(v as string) ? (v as T) : dflt;
}

/** Only http(s), mailto: and tel: links; anything else becomes "". */
export function safeHref(v: unknown): string {
  const s = line(v, 1000);
  if (!s) return "";
  if (/^mailto:[^\s"<>]+$/i.test(s) || /^tel:\+?[\d\-(). ]+$/i.test(s)) return s;
  try {
    const u = new URL(s);
    if (u.protocol !== "https:" && u.protocol !== "http:") return "";
    return u.toString();
  } catch {
    return "";
  }
}

/** Image sources: http(s) URLs only (data: URIs and attachments are not sent). Kept raw so the check can flag http. */
export function safeImageSrc(v: unknown): string {
  const s = line(v, 1000);
  if (!s) return "";
  try {
    const u = new URL(s);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : "";
  } catch {
    return "";
  }
}

let idSeq = 0;
/** A short block id (deterministic enough for tests; callers may pass their own). */
export function newBlockId(seed?: string): string {
  idSeq = (idSeq + 1) % 1_000_000;
  const base = (seed ?? "b").replace(/[^a-z0-9]/gi, "").slice(0, 6).toLowerCase() || "b";
  return `${base}${Date.now().toString(36).slice(-5)}${idSeq.toString(36)}`;
}
function cleanId(v: unknown, i: number): string {
  const s = typeof v === "string" ? v.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 40) : "";
  return s || `b${i + 1}`;
}

function cleanCard(raw: unknown): CanvasCard | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const card: CanvasCard = {
    title: line(r.title, 120),
    text: str(r.text, 600).trim(),
    imageUrl: safeImageSrc(r.imageUrl),
    imageAlt: line(r.imageAlt, 160),
    href: safeHref(r.href),
    cta: line(r.cta, 40),
  };
  return card.title || card.text || card.imageUrl ? card : null;
}

/** One block from untrusted JSON; unknown types are dropped. */
export function cleanBlock(raw: unknown, i = 0): CanvasBlock | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const b = cleanBlockBase(r, cleanId(r.id, i));
  if (!b) return null;
  const style = cleanSectionStyle(r.style);
  return style ? { ...b, style } : b;
}

function cleanBlockBase(r: Record<string, unknown>, id: string): CanvasBlockBase | null {
  switch (r.type) {
    case "header":
      return { id, type: "header", tagline: line(r.tagline, 80) };
    case "headline":
      return { id, type: "headline", text: line(r.text, 160), sub: line(r.sub, 300), size: num(r.size, CANVAS_FONT_PX.headlineMin, CANVAS_FONT_PX.headlineMax, 28) };
    case "text":
      return { id, type: "text", text: str(r.text, 4000).trim(), align: pick(r.align, ["left", "center"] as const, "left") };
    case "image":
      return { id, type: "image", src: safeImageSrc(r.src), alt: line(r.alt, 200), href: safeHref(r.href), width: num(r.width, 80, 600, 600), caption: line(r.caption, 200) };
    case "button":
      return { id, type: "button", label: line(r.label, 50), href: safeHref(r.href), color: pick(r.color, ["accent", "gold", "white"] as const, "accent") };
    case "qr":
      return { id, type: "qr", url: safeHref(r.url), src: safeImageSrc(r.src), caption: line(r.caption, 160), size: num(r.size, 100, 300, 180) };
    case "cards": {
      const cards = (Array.isArray(r.cards) ? r.cards : []).map(cleanCard).filter((c): c is CanvasCard => c !== null).slice(0, CANVAS_MAX_CARDS);
      const kind = pick(r.kind, ["drops", "vendor", "deals", "blog", "culture", "custom"] as const, "custom");
      return { id, type: "cards", kind, heading: line(r.heading, 120) || CARD_KIND_LABEL[kind], columns: Number(r.columns) === 2 ? 2 : 1, cards };
    }
    case "review":
      return { id, type: "review", quote: str(r.quote, 600).trim(), name: line(r.name, 40), href: safeHref(r.href) };
    case "hours":
      return { id, type: "hours", note: line(r.note, 200) };
    case "divider":
      return { id, type: "divider" };
    case "spacer":
      return { id, type: "spacer", height: num(r.height, 8, 80, 24) };
    case "countdown": {
      const ms = Date.parse(line(r.endsAt, 40));
      return { id, type: "countdown", endsAt: Number.isFinite(ms) ? new Date(ms).toISOString() : "", label: line(r.label, 80), href: safeHref(r.href) };
    }
    case "poll": {
      const options = (Array.isArray(r.options) ? r.options : []).map((o) => line(o, 60)).filter(Boolean).slice(0, POLL_MAX_OPTIONS);
      return { id, type: "poll", question: line(r.question, 160), options, href: safeHref(r.href) };
    }
    case "design":
      return { id, type: "design", ...cleanDesignFields(r, { line, safeHref, safeImageSrc }) };
    case "columns":
      return { id, type: "columns", ...cleanColumns(r, { line, str, safeHref, safeImageSrc }) };
    case "overlay":
      return { id, type: "overlay", ...cleanOverlay(r, { line, str, safeHref, safeImageSrc }) };
    default:
      return null;
  }
}

/** Clean a whole canvas from untrusted JSON (a browser, the database, the AI). */
export function normalizeCanvas(raw: unknown): CanvasDoc {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const seen = new Set<string>();
  const blocks: CanvasBlock[] = [];
  const list = Array.isArray(r.blocks) ? r.blocks : [];
  for (let i = 0; i < list.length && blocks.length < CANVAS_MAX_BLOCKS; i++) {
    const b = cleanBlock(list[i], i);
    if (!b) continue;
    let id = b.id;
    while (seen.has(id)) id = `${b.id}x${blocks.length}`;
    seen.add(id);
    blocks.push({ ...b, id });
  }
  return {
    version: 1,
    subject: line(r.subject, SUBJECT_MAX),
    preheader: line(r.preheader, PREHEADER_MAX),
    theme: pick(r.theme, ["dark", "light"] as const, "dark"),
    useForEmail: r.useForEmail !== false,
    blocks,
  };
}

/** A fresh block of a type, with sensible starting words. */
export function blankBlock(type: CanvasBlockType, id: string = newBlockId(type)): CanvasBlock {
  const base = cleanBlock({ id, type }, 0);
  if (!base) throw new Error(`unknown block type ${type}`);
  if (base.type === "headline") base.text = "This week at Greenway";
  if (base.type === "text") base.text = "Write a short note to your members.";
  if (base.type === "button") base.label = "Shop the menu";
  if (base.type === "header") base.tagline = "Newsletter";
  if (base.type === "countdown") {
    base.endsAt = new Date(Date.now() + 3 * 86400_000).toISOString();
    base.label = "The deal ends in";
  }
  if (base.type === "poll") {
    base.question = "What should we stock more of?";
    base.options = ["Option 1", "Option 2"];
  }
  if (base.type === "overlay") {
    base.heading = "Big news this week";
    base.text = "One short line about it.";
  }
  if (base.type === "columns") {
    base.items = base.items.map((c, n) => ({ ...c, text: `Column ${n + 1} words.` }));
  }
  return base;
}

/** The starter layout (Q-22-5 (a) sections) for a new canvas. */
export function starterCanvas(title: string): CanvasDoc {
  return normalizeCanvas({
    subject: title ? `Greenway Marijuana: ${title}` : "",
    preheader: "",
    theme: "dark",
    useForEmail: true,
    blocks: [
      { id: "header", type: "header", tagline: "Newsletter" },
      { id: "headline", type: "headline", text: title || "This week at Greenway", sub: "", size: 28 },
      { id: "intro", type: "text", text: "A quick look at what is new in the store this week.", align: "center" },
      { id: "drops", type: "cards", kind: "drops", heading: "Fresh drops", columns: 2, cards: [] },
      { id: "vendor", type: "cards", kind: "vendor", heading: "New vendor", columns: 1, cards: [] },
      { id: "deals", type: "cards", kind: "deals", heading: "Deals", columns: 1, cards: [] },
      { id: "blog", type: "cards", kind: "blog", heading: "From the blog", columns: 1, cards: [] },
      { id: "culture", type: "cards", kind: "culture", heading: "Culture pick", columns: 1, cards: [] },
      { id: "hours", type: "hours", note: "" },
    ],
  });
}

/** Move a block up (-1) or down (+1); out-of-range moves return the same list. */
export function moveBlock(blocks: CanvasBlock[], id: string, dir: -1 | 1): CanvasBlock[] {
  const i = blocks.findIndex((b) => b.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= blocks.length) return blocks;
  const next = blocks.slice();
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

// ── Links, UTM and inline text ────────────────────────────────────────────

/** Add UTM tags to links that point at our own site, so clicks show in analytics. */
export function withUtm(href: string, ownHost: string, campaign: string, content: string): string {
  if (!/^https?:/i.test(href)) return href;
  try {
    const u = new URL(href);
    const own = ownHost.replace(/^www\./, "").toLowerCase();
    const host = u.hostname.replace(/^www\./, "").toLowerCase();
    if (host !== own && !host.endsWith(`.${own}`)) return href;
    if (!u.searchParams.has("utm_source")) u.searchParams.set("utm_source", "newsletter");
    if (!u.searchParams.has("utm_medium")) u.searchParams.set("utm_medium", "email");
    if (campaign && !u.searchParams.has("utm_campaign")) u.searchParams.set("utm_campaign", campaign.slice(0, 80));
    if (content && !u.searchParams.has("utm_content")) u.searchParams.set("utm_content", content.slice(0, 60));
    return u.toString();
  } catch {
    return href;
  }
}

const INLINE_LINK_RE = /\[([^\]\n]{1,80})\]\(([^)\s]{1,1000})\)/g;
const BOLD_RE = /\*\*([^*\n]{1,200})\*\*/g;

/** Text with [label](https://link) and **bold**, escaped, as HTML. */
export function inlineHtml(raw: string, linkColor: string, link: (href: string) => string): string {
  let out = "";
  let last = 0;
  for (const m of raw.matchAll(INLINE_LINK_RE)) {
    const href = safeHref(m[2]);
    out += boldHtml(escapeHtml(raw.slice(last, m.index)));
    out += href
      ? `<a href="${escapeHtml(link(href))}" style="color:${linkColor};text-decoration:underline">${boldHtml(escapeHtml(m[1]))}</a>`
      : boldHtml(escapeHtml(m[1]));
    last = (m.index ?? 0) + m[0].length;
  }
  out += boldHtml(escapeHtml(raw.slice(last)));
  return out;
}
function boldHtml(escaped: string): string {
  return escaped.replace(BOLD_RE, "<strong>$1</strong>");
}
/** The same text for the plain-text part: [label](link) becomes "label (link)". */
export function inlineText(raw: string): string {
  return raw.replace(INLINE_LINK_RE, (_m, label: string, href: string) => (safeHref(href) ? `${label} (${safeHref(href)})` : label)).replace(BOLD_RE, "$1");
}

// ── Rendering ─────────────────────────────────────────────────────────────

export type RenderOpts = {
  businessName: string;
  address: string;
  siteUrl: string;
  hours: string;
  /** The member's unsubscribe page; null on previews and tests (a sample link is shown). */
  unsubscribeUrl: string | null;
  /** "View in your browser" link (the newsletter's public page). */
  webUrl: string | null;
  /** utm_campaign value (the post slug). */
  campaign: string;
  /** D243 E-1: the locked brand frame (null/off = the pre-E-1 look). */
  frame?: BrandFrame | null;
  /** D243 E-1: issue number and date for the frame header. */
  issue?: FrameIssue | null;
  phone?: string;
  phoneHref?: string;
  /** D243 E-3: preview only. Wraps each section with data-gw-block="id" so the editor can outline it. Never set when sending. */
  markBlocks?: boolean;
  /** D294: preview only. Design sections without a picture (or with an old one) show a placeholder / note. Never set when sending. */
  pendingDesigns?: boolean;
  /** D243 E-6: the member's first name for {{first_name}} (absent = the fallback, e.g. "there"). */
  firstName?: string | null;
};

/** D243 E-1: true when the brand frame wraps this email. */
export function frameOn(o: RenderOpts): o is RenderOpts & { frame: BrandFrame } {
  return !!o.frame && o.frame.enabled;
}

/** The sample unsubscribe link used in previews and size checks (as long as a real one). */
export const SAMPLE_UNSUBSCRIBE_URL = "https://www.greenwaymarijuana.com/unsubscribe?token=sample-0000000000000000000000000000000000000000000000000000000000000000";

function paragraphs(text: string): string[] {
  return text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
}

function btnColors(c: "accent" | "gold" | "white", t: ThemeColors): { bg: string; fg: string } {
  if (c === "gold") return { bg: t.gold, fg: "#000000" };
  if (c === "white") return { bg: "#ffffff", fg: "#000000" };
  return { bg: t.accent, fg: t.onAccent };
}

function imgTag(src: string, alt: string, width: number, extra = ""): string {
  return `<img src="${escapeHtml(src)}" width="${width}" alt="${escapeHtml(alt)}" style="display:block;width:100%;max-width:${width}px;height:auto;border:0;outline:none;text-decoration:none${extra}"/>`;
}

function cardHtml(c: CanvasCard, t: ThemeColors, width: number, link: (h: string) => string): string {
  const img = c.imageUrl ? (c.href ? `<a href="${escapeHtml(link(c.href))}">${imgTag(c.imageUrl, c.imageAlt || c.title, width, ";border-radius:10px")}</a>` : imgTag(c.imageUrl, c.imageAlt || c.title, width, ";border-radius:10px")) : "";
  const title = c.title ? `<p style="margin:10px 0 4px;color:${t.text};font-size:16px;font-weight:bold;line-height:1.3">${escapeHtml(c.title)}</p>` : "";
  const text = c.text ? `<p style="margin:0;color:${t.muted};font-size:${CANVAS_FONT_PX.card}px;line-height:1.55">${inlineHtml(c.text, t.accent, link)}</p>` : "";
  const cta = c.href ? `<p style="margin:8px 0 0"><a href="${escapeHtml(link(c.href))}" style="color:${t.accent};font-size:${CANVAS_FONT_PX.card}px;font-weight:bold;text-decoration:none">${escapeHtml(c.cta || "Take a look")} &rarr;</a></p>` : "";
  return `${img}${title}${text}${cta}`;
}

function blockHtml(b: CanvasBlock, t: ThemeColors, o: RenderOpts, theme: CanvasTheme = "dark"): string {
  const link = (h: string) => withUtm(h, hostOf(o.siteUrl), o.campaign, b.id);
  const pad = "padding:12px 28px";
  switch (b.type) {
    case "header":
      return `<tr><td style="padding:28px 28px 8px;text-align:center"><p style="margin:0;font-size:${EMAIL_FONT_PX.brand}px;font-weight:bold;color:${t.accent};letter-spacing:0.5px">${escapeHtml(o.businessName)}</p>${b.tagline ? `<p style="margin:6px 0 0;color:${t.gold};font-size:${CANVAS_FONT_PX.small}px;text-transform:uppercase;letter-spacing:2px">${escapeHtml(b.tagline)}</p>` : ""}</td></tr>`;
    case "headline":
      if (!b.text && !b.sub) return "";
      return `<tr><td style="${pad};text-align:center">${b.text ? `<h1 style="margin:8px 0 6px;color:${t.text};font-size:${b.size}px;line-height:1.2">${escapeHtml(b.text)}</h1>` : ""}${b.sub ? `<p style="margin:0;color:${t.muted};font-size:${CANVAS_FONT_PX.text}px;line-height:1.6">${escapeHtml(b.sub)}</p>` : ""}</td></tr>`;
    case "text": {
      const ps = paragraphs(b.text);
      if (ps.length === 0) return "";
      return `<tr><td style="${pad};text-align:${b.align}">${ps.map((p) => `<p style="margin:0 0 12px;color:${t.muted};font-size:${CANVAS_FONT_PX.text}px;line-height:1.6">${inlineHtml(p, t.accent, link).replace(/\n/g, "<br/>")}</p>`).join("")}</td></tr>`;
    }
    case "image": {
      if (!b.src) return "";
      const img = imgTag(b.src, b.alt, b.width, ";margin:0 auto;border-radius:12px");
      const wrapped = b.href ? `<a href="${escapeHtml(link(b.href))}" style="text-decoration:none">${img}</a>` : img;
      const cap = b.caption ? `<p style="margin:8px 0 0;color:${t.muted};font-size:${CANVAS_FONT_PX.small}px;line-height:1.5">${escapeHtml(b.caption)}</p>` : "";
      return `<tr><td align="center" style="${pad};text-align:center">${wrapped}${cap}</td></tr>`;
    }
    case "button": {
      if (!b.label || !b.href) return "";
      const c = btnColors(b.color, t);
      return `<tr><td align="center" style="padding:16px 28px"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:${c.bg};border-radius:999px"><a href="${escapeHtml(link(b.href))}" style="display:inline-block;padding:14px 28px;color:${c.fg};font-size:${EMAIL_FONT_PX.button}px;font-weight:bold;text-decoration:none;border-radius:999px">${escapeHtml(b.label)}</a></td></tr></table></td></tr>`;
    }
    case "qr": {
      if (!b.src) return "";
      const img = imgTag(b.src, b.caption || "QR code", b.size, ";margin:0 auto;background:#ffffff;border-radius:8px");
      const wrapped = b.url ? `<a href="${escapeHtml(link(b.url))}">${img}</a>` : img;
      return `<tr><td align="center" style="${pad};text-align:center">${wrapped}${b.caption ? `<p style="margin:8px 0 0;color:${t.muted};font-size:${CANVAS_FONT_PX.small}px">${escapeHtml(b.caption)}</p>` : ""}</td></tr>`;
    }
    case "cards": {
      if (b.cards.length === 0) return "";
      const head = b.heading ? `<p style="margin:0 0 10px;color:${t.gold};font-size:${CANVAS_FONT_PX.small}px;font-weight:bold;text-transform:uppercase;letter-spacing:2px">${escapeHtml(b.heading)}</p>` : "";
      let rows = "";
      if (b.columns === 2) {
        for (let i = 0; i < b.cards.length; i += 2) {
          const a = b.cards[i];
          const c = b.cards[i + 1];
          rows += `<tr><td class="gw-col" width="50%" valign="top" style="padding:0 6px 16px 0">${cardHtml(a, t, 266, link)}</td><td class="gw-col" width="50%" valign="top" style="padding:0 0 16px 6px">${c ? cardHtml(c, t, 266, link) : ""}</td></tr>`;
        }
      } else {
        rows = b.cards.map((c) => `<tr><td valign="top" style="padding:0 0 16px">${cardHtml(c, t, 544, link)}</td></tr>`).join("");
      }
      return `<tr><td style="${pad}">${head}<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table></td></tr>`;
    }
    case "review": {
      if (!b.quote) return "";
      const who = b.name ? `<p style="margin:8px 0 0;color:${t.gold};font-size:${CANVAS_FONT_PX.small}px">&mdash; ${escapeHtml(b.name)}${b.href ? ` &middot; <a href="${escapeHtml(b.href)}" style="color:${t.gold}">Read on Google</a>` : ""}</p>` : "";
      return `<tr><td style="${pad}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="border-left:3px solid ${t.accent};padding:4px 0 4px 16px"><p style="margin:0;color:${t.text};font-size:${CANVAS_FONT_PX.text}px;font-style:italic;line-height:1.6">&ldquo;${escapeHtml(b.quote)}&rdquo;</p>${who}</td></tr></table></td></tr>`;
    }
    case "hours":
      return `<tr><td style="${pad};text-align:center"><p style="margin:0;color:${t.gold};font-size:${CANVAS_FONT_PX.small}px;font-weight:bold;text-transform:uppercase;letter-spacing:2px">Hours</p><p style="margin:6px 0 0;color:${t.text};font-size:${CANVAS_FONT_PX.text}px">${escapeHtml(o.hours)}</p><p style="margin:4px 0 0;color:${t.muted};font-size:${CANVAS_FONT_PX.small}px">${escapeHtml(o.address)}</p>${b.note ? `<p style="margin:6px 0 0;color:${t.muted};font-size:${CANVAS_FONT_PX.small}px">${escapeHtml(b.note)}</p>` : ""}</td></tr>`;
    case "divider":
      return `<tr><td style="padding:8px 28px"><div style="height:1px;line-height:1px;font-size:1px;background:${t.border}">&nbsp;</div></td></tr>`;
    case "spacer":
      return `<tr><td style="height:${b.height}px;line-height:${b.height}px;font-size:1px">&nbsp;</td></tr>`;
    case "countdown": {
      const src = b.endsAt ? countdownImageUrl(o.siteUrl, b.endsAt, theme) : "";
      if (!src) return "";
      const img = imgTag(src, `${b.label || "Time left"}: ends ${formatEndsAt(b.endsAt)}`, COUNTDOWN_W, ";margin:0 auto;border-radius:14px");
      const wrapped = b.href ? `<a href="${escapeHtml(link(b.href))}" style="text-decoration:none">${img}</a>` : img;
      const label = b.label ? `<p style="margin:0 0 10px;color:${t.gold};font-size:${CANVAS_FONT_PX.small}px;font-weight:bold;text-transform:uppercase;letter-spacing:2px">${escapeHtml(b.label)}</p>` : "";
      return `<tr><td align="center" style="${pad};text-align:center">${label}${wrapped}<p style="margin:8px 0 0;color:${t.muted};font-size:${CANVAS_FONT_PX.small}px">Ends ${escapeHtml(formatEndsAt(b.endsAt))} (Pacific)</p></td></tr>`;
    }
    case "poll": {
      if (!b.question || b.options.length < POLL_MIN_OPTIONS) return "";
      const target = pollTarget(b.href, o.siteUrl);
      const opts = b.options
        .map((label, i) => `<tr><td style="padding:0 0 8px"><a href="${escapeHtml(withUtm(target, hostOf(o.siteUrl), o.campaign, pollContent(b.id, i + 1)))}" style="display:block;padding:12px 16px;border:1px solid ${t.accent};border-radius:10px;color:${t.text};font-size:${CANVAS_FONT_PX.text}px;font-weight:bold;text-decoration:none;text-align:center">${escapeHtml(label)}</a></td></tr>`)
        .join("");
      return `<tr><td style="${pad}"><p style="margin:0 0 4px;color:${t.gold};font-size:${CANVAS_FONT_PX.small}px;font-weight:bold;text-transform:uppercase;letter-spacing:2px">Quick poll</p><p style="margin:0 0 12px;color:${t.text};font-size:17px;font-weight:bold;line-height:1.4">${escapeHtml(b.question)}</p><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${opts}</table><p style="margin:4px 0 0;color:${t.muted};font-size:${CANVAS_FONT_PX.small}px">One tap is your vote.</p></td></tr>`;
    }
    case "design": {
      // D243 decision 1: the design is a picture; the timer, prices and links stay live HTML.
      const img = designImageHtml(b, link) || (o.pendingDesigns ? pendingDesignHtml(b, t) : "");
      const timerSrc = b.timerEndsAt ? countdownImageUrl(o.siteUrl, b.timerEndsAt, theme) : "";
      const timer = timerSrc
        ? `<tr><td align="center" style="padding:14px 28px 0;text-align:center">${imgTag(timerSrc, `Time left: ends ${formatEndsAt(b.timerEndsAt)}`, COUNTDOWN_W, ";margin:0 auto;border-radius:14px")}<p style="margin:6px 0 0;color:${t.muted};font-size:${CANVAS_FONT_PX.small}px">Ends ${escapeHtml(formatEndsAt(b.timerEndsAt))} (Pacific)</p></td></tr>`
        : "";
      const rows = b.products.length ? `<tr><td style="padding:8px 28px 4px">${productRowsHtml(b.products, t, link)}</td></tr>` : "";
      if (!img && !timer && !rows) return "";
      const old = o.pendingDesigns && designStale(b) ? `<tr><td style="padding:6px 12px;background:#7a4a00;color:#ffffff;font-size:12px;font-weight:bold;text-align:center">Preview note: this picture is out of date. Press Make picture in step 4 to update it.</td></tr>` : "";
      const imgRow = img ? `${old}<tr><td align="center" data-gw-design="${escapeHtml(b.id)}" style="${b.bleed ? "padding:0" : pad};text-align:center;line-height:0;font-size:0">${img}</td></tr>` : "";
      return `${imgRow}${timer}${rows}`;
    }
    case "columns":
      return columnsHtml(b, t, link, (x) => inlineHtml(x, t.accent, link));
    case "overlay":
      return overlayHtml(b, t, link, (x) => inlineHtml(x, t.accent, link));
  }
}

/** D294: preview-only stand-in for a design section that has no picture yet (same height as it will be). */
function pendingDesignHtml(b: DesignSectionFields, t: ThemeColors): string {
  const w = designDisplayWidth(b);
  const h = Math.round((emailHeightOf(b.design) * w) / EMAIL_COLUMN_PX);
  const bg = /^https:\/\//i.test(b.image) ? `background:#222 url('${escapeHtml(b.image)}') center/cover no-repeat;` : "background:#222;";
  return `<div style="${bg}width:100%;max-width:${w}px;height:${h}px;margin:0 auto;box-sizing:border-box;border:3px dashed #ffb000;display:table"><div style="display:table-cell;vertical-align:middle;text-align:center;padding:12px;line-height:1.4;font-size:14px;color:#ffffff;text-shadow:0 1px 3px #000"><b>Design section, picture not made yet</b><br/>Press Make picture (or Make it move) in step 4 to put this design in the email.<br/><span style="font-size:12px;color:${t.gold}">Only shown in this preview, never sent like this.</span></div></div>`;
}

/** One section: its own colours when styled, wrapped in its look, marked on previews. */
function sectionHtml(b: CanvasBlock, t: ThemeColors, o: RenderOpts, theme: CanvasTheme): string {
  const rows = b.style ? wrapStyled(blockHtml(b, styledColors(t, b.style), o, theme), b.style, t) : blockHtml(b, t, o, theme);
  if (!o.markBlocks || !rows) return rows;
  return `<tr><td data-gw-block="${escapeHtml(b.id)}" style="padding:0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table></td></tr>`;
}

/** Poll answers must land on our own site, or the tap cannot be counted. */
export function pollTarget(href: string, siteUrl: string): string {
  const own = hostOf(siteUrl).replace(/^www\./, "").toLowerCase();
  const host = hostOf(href).replace(/^www\./, "").toLowerCase();
  return href && own && (host === own || host.endsWith(`.${own}`)) ? href : `${siteUrl.replace(/\/$/, "")}/`;
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

/** The email HTML. The warnings and the unsubscribe link are always added here. */
export function renderCanvasEmail(doc: CanvasDoc, o: RenderOpts): string {
  // D243 E-6: {{first_name}} becomes the member's first name (or the fallback) so braces never reach an inbox.
  return applyMergeTags(renderCanvasHtml(doc, o), o.firstName, "html");
}

function renderCanvasHtml(doc: CanvasDoc, o: RenderOpts): string {
  const t = THEMES[doc.theme];
  const unsub = o.unsubscribeUrl ?? SAMPLE_UNSUBSCRIBE_URL;
  const pre = doc.preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:${t.bg};opacity:0">${escapeHtml(doc.preheader)}${"&#8199;&#65279;&#847; ".repeat(20)}</div>`
    : "";
  const web = o.webUrl
    ? `<tr><td style="padding:0 0 10px;text-align:center"><a href="${escapeHtml(o.webUrl)}" style="color:#8a8a8a;font-size:${CANVAS_FONT_PX.small}px;text-decoration:underline">View in your browser</a></td></tr>`
    : "";
  const framed = frameOn(o);
  // With the frame on, its header replaces the old "Header" section.
  const body = (framed ? frameHeaderHtml(o.frame!, t, doc.theme, o, o.issue) + "\n" : "") + doc.blocks.filter((b) => !(framed && b.type === "header")).map((b) => sectionHtml(b, t, o, doc.theme)).join("\n");
  const footer = framed
    ? frameFooterHtml(o.frame!, t, o, unsub)
    : `<tr><td data-gw-footer="fixed" style="padding:20px 28px 28px;border-top:1px solid ${t.border}">${warningsFooterHtml(EMAIL_FONT_PX.warnings)}<p style="margin:16px 0 0;color:#8a8a8a;font-size:${EMAIL_FONT_PX.warnings}px;line-height:1.6;text-align:center">${escapeHtml(o.businessName)} &middot; ${escapeHtml(o.address)}<br/>You're receiving this because you joined the Greenway loyalty program.<br/><a data-gw-unsubscribe="1" href="${escapeHtml(unsub)}" style="color:#8a8a8a;text-decoration:underline">Unsubscribe from these emails</a></p></td></tr>`;
  // D298: library/uploaded fonts used by the frame (apps that block them fall back to Arial).
  const fontCss = framed ? frameFontCss(o.frame!, o.siteUrl) : "";
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><meta name="color-scheme" content="${doc.theme === "dark" ? "dark" : "light"}"/><title>${escapeHtml(doc.subject || o.businessName)}</title>
${fontCss ? `<style>${fontCss}</style>\n` : ""}<style>@media only screen and (max-width:620px){.gw-col{display:block!important;width:100%!important;padding:0 0 16px!important}}</style></head>
<body style="margin:0;padding:0;background:${t.bg};font-family:Arial,Helvetica,sans-serif">${pre}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${t.bg}"><tr><td align="center" style="padding:20px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%">${web}</table>
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:${t.card};border:1px solid ${t.border};border-radius:16px">
${body}
${footer}
</table></td></tr></table></body></html>`;
}

/** The plain-text part (sent with the HTML; also read by some spam filters). */
export function canvasPlainText(doc: CanvasDoc, o: RenderOpts): string {
  const out: string[] = [];
  const framed = frameOn(o);
  if (framed) out.push(...frameHeaderText(o.frame!, o, o.issue));
  for (const b of doc.blocks) {
    switch (b.type) {
      case "header":
        if (framed) break;
        out.push(o.businessName.toUpperCase() + (b.tagline ? ` | ${b.tagline}` : ""));
        break;
      case "headline":
        if (b.text) out.push(b.text);
        if (b.sub) out.push(b.sub);
        break;
      case "text":
        if (b.text) out.push(inlineText(b.text));
        break;
      case "image":
        if (b.caption || b.alt) out.push(`[${b.caption || b.alt}]${b.href ? ` ${b.href}` : ""}`);
        break;
      case "button":
        if (b.label && b.href) out.push(`${b.label}: ${withUtm(b.href, hostOf(o.siteUrl), o.campaign, b.id)}`);
        break;
      case "qr":
        if (b.url) out.push(`${b.caption || "Scan or open"}: ${b.url}`);
        break;
      case "cards":
        if (b.cards.length) {
          out.push(b.heading.toUpperCase());
          for (const c of b.cards) out.push(`- ${[c.title, inlineText(c.text)].filter(Boolean).join(": ")}${c.href ? ` ${c.href}` : ""}`);
        }
        break;
      case "review":
        if (b.quote) out.push(`"${b.quote}"${b.name ? ` - ${b.name}` : ""}`);
        break;
      case "hours":
        out.push(`Hours: ${o.hours}. ${o.address}${b.note ? `. ${b.note}` : ""}`);
        break;
      case "divider":
        out.push("----");
        break;
      case "spacer":
        break;
      case "countdown":
        if (b.endsAt) out.push(`${b.label || "Ends"}: ${formatEndsAt(b.endsAt)} (Pacific)${b.href ? ` ${b.href}` : ""}`);
        break;
      case "poll":
        if (b.question && b.options.length >= POLL_MIN_OPTIONS) {
          const target = pollTarget(b.href, o.siteUrl);
          out.push(`QUICK POLL: ${b.question}`);
          b.options.forEach((label, i) => out.push(`- ${label}: ${withUtm(target, hostOf(o.siteUrl), o.campaign, pollContent(b.id, i + 1))}`));
        }
        break;
      case "design":
        if (b.src && (b.alt || b.href)) out.push(`[${b.alt || "Picture"}]${b.href ? ` ${withUtm(b.href, hostOf(o.siteUrl), o.campaign, b.id)}` : ""}`);
        if (b.timerEndsAt) out.push(`Ends: ${formatEndsAt(b.timerEndsAt)} (Pacific)`);
        if (b.products.length) out.push(productRowsText(b.products).join("\n"));
        break;
      case "columns":
        out.push(...columnsText(b, inlineText));
        break;
      case "overlay":
        out.push(...overlayText(b, inlineText));
        break;
    }
  }
  if (framed) out.push("", ...frameFooterText(o.frame!, o, o.unsubscribeUrl ?? SAMPLE_UNSUBSCRIBE_URL));
  else out.push("", warningsFooterText(), "", `${o.businessName} | ${o.address}`, "You're receiving this because you joined the Greenway loyalty program.", `Unsubscribe: ${o.unsubscribeUrl ?? SAMPLE_UNSUBSCRIBE_URL}`);
  if (o.webUrl) out.unshift(`View in your browser: ${o.webUrl}`, "");
  return applyMergeTags(out.join("\n\n").replace(/\n{3,}/g, "\n\n").trim() + "\n", o.firstName, "text");
}

// ── Send-readiness check ──────────────────────────────────────────────────

export type CanvasImageRef = { blockId: string; url: string; alt: string; displayWidth: number; role: "image" | "card" | "qr" | "design" | "overlay" | "column" };
export type ImageInfo = { bytes: number | null; mime: string | null; width: number | null; error?: string };
export type CanvasIssue = { level: "must-fix" | "heads-up"; code: string; text: string; blockId?: string };
export type CanvasCheck = {
  ok: boolean;
  htmlBytes: number;
  textBytes: number;
  imageBytes: number;
  imageCount: number;
  /** Bytes a reader downloads on open: HTML plus every image. */
  totalBytes: number;
  issues: CanvasIssue[];
};

/** Every image the email shows, with the width it is shown at. */
export function imagesIn(doc: CanvasDoc): CanvasImageRef[] {
  const out: CanvasImageRef[] = [];
  for (const b of doc.blocks) {
    if (b.type === "image" && b.src) out.push({ blockId: b.id, url: b.src, alt: b.alt, displayWidth: b.width, role: "image" });
    if (b.type === "qr" && b.src) out.push({ blockId: b.id, url: b.src, alt: b.caption || "QR code", displayWidth: b.size, role: "qr" });
    if (b.type === "design" && b.src) out.push({ blockId: b.id, url: b.src, alt: b.alt, displayWidth: designDisplayWidth(b), role: "design" });
    if (b.type === "cards") for (const c of b.cards) if (c.imageUrl) out.push({ blockId: b.id, url: c.imageUrl, alt: c.imageAlt || c.title, displayWidth: b.columns === 2 ? 266 : 544, role: "card" });
    if (b.type === "overlay" && b.src) out.push({ blockId: b.id, url: b.src, alt: b.alt || b.heading, displayWidth: 544, role: "overlay" });
    if (b.type === "columns") for (const c of b.items) if (c.imageUrl) out.push({ blockId: b.id, url: c.imageUrl, alt: c.imageAlt || c.title, displayWidth: columnWidth(b.items.length), role: "column" });
  }
  return out;
}

export function byteLength(s: string): number {
  return new TextEncoder().encode(s).length;
}

function kb(n: number): string {
  return `${Math.round(n / 1024)} KB`;
}

/**
 * Everything that would stop the email going out cleanly. `images` comes
 * from the server (HEAD/GET of each hosted image); when it is missing the
 * image weights are simply not checked yet ("Run the send check").
 */
export function checkCanvas(doc: CanvasDoc, html: string, text: string, images?: Map<string, ImageInfo>): CanvasCheck {
  const issues: CanvasIssue[] = [];
  const must = (code: string, t: string, blockId?: string) => issues.push({ level: "must-fix", code, text: t, blockId });
  const warn = (code: string, t: string, blockId?: string) => issues.push({ level: "heads-up", code, text: t, blockId });
  const htmlBytes = byteLength(html);
  const textBytes = byteLength(text);

  if (doc.blocks.length === 0) must("empty", "The canvas is empty. Add some sections.");
  if (!doc.subject.trim()) must("subject", "Add a subject line.");
  else if (doc.subject.length > SUBJECT_IDEAL) warn("subject-long", `The subject is ${doc.subject.length} characters; phones show about ${SUBJECT_IDEAL}.`);
  if (!doc.preheader.trim()) warn("preheader", "Add a preheader: the grey line inboxes show after the subject.");

  if (htmlBytes > GMAIL_CLIP_BYTES) must("clip", `The email is ${kb(htmlBytes)}. Gmail cuts off anything over 102 KB (and hides the warnings and unsubscribe). Remove or shorten sections.`);
  else if (htmlBytes > SAFE_HTML_BYTES) warn("near-clip", `The email is ${kb(htmlBytes)}, close to Gmail's 102 KB cut-off.`);

  if (!hasAllWarnings(html)) must("warnings", "The four required warnings are missing (WAC 314-55-155(7)).");
  if (!warningsSizeOk(EMAIL_FONT_PX.warnings, largestFontPx(html))) must("warnings-size", "The warnings must be at least 10% of the largest text size.");
  if (!/data-gw-unsubscribe="1" href="https?:\/\//.test(html)) must("unsubscribe", "The unsubscribe link is missing.");
  if (/<script|javascript:|<form|<iframe|<object|<embed/i.test(html)) must("unsafe", "Email clients block scripts, forms and embeds. Remove them.");
  if (/src="data:/i.test(html)) must("data-uri", "An image is pasted in as data. Upload it to the media library so it is hosted.");

  let imageBytes = 0;
  const refs = imagesIn(doc);
  for (const r of refs) {
    if (!/^https:\/\//i.test(r.url)) must("image-http", `An image is not on a secure (https) link: ${r.url.slice(0, 80)}`, r.blockId);
    if (!r.alt.trim()) warn("alt", "An image has no description (alt text). Many inboxes hide pictures until the reader allows them.", r.blockId);
    const info = images?.get(r.url);
    if (!info) continue;
    if (info.error) {
      must("image-missing", `An image could not be loaded (${info.error}): ${r.url.slice(0, 80)}`, r.blockId);
      continue;
    }
    const bytes = info.bytes ?? 0;
    imageBytes += bytes;
    const gif = info.mime === "image/gif";
    if (gif ? bytes > GIF_BLOCK_BYTES : bytes > IMAGE_BLOCK_BYTES) must("image-heavy", `An image is ${kb(bytes)}. Press Compress images.`, r.blockId);
    else if (gif ? bytes > GIF_WARN_BYTES : bytes > IMAGE_WARN_BYTES) warn("image-weight", `An image is ${kb(bytes)}; Compress images makes it load faster on phones.`, r.blockId);
    if (info.mime === "image/webp") warn("webp", "A WebP image does not show in Outlook for Windows. Compress images turns it into JPEG or PNG.", r.blockId);
    if (info.mime === "image/svg+xml") must("svg", "SVG images do not show in most inboxes. Use PNG or JPEG.", r.blockId);
    if (info.width && info.width > EMAIL_MAX_IMAGE_WIDTH) warn("image-wide", `An image is ${info.width} px wide; the email never shows more than ${EMAIL_MAX_IMAGE_WIDTH}. Compress images resizes it.`, r.blockId);
  }
  if (imageBytes > TOTAL_IMAGES_WARN_BYTES) warn("images-total", `All the images together are ${kb(imageBytes)}. Readers on phone data wait for that; compress or remove some.`);

  // D243 E-3: a template's "Replace:" words must all be written before sending.
  if (JSON.stringify([doc.subject, doc.preheader, doc.blocks]).includes(TEMPLATE_PLACEHOLDER)) must("placeholder", `Some template words still start with "${TEMPLATE_PLACEHOLDER}". Write your own words there first.`, doc.blocks.find((b) => JSON.stringify(b).includes(TEMPLATE_PLACEHOLDER))?.id);

  // D243 E-6: merge tags and readability.
  for (const d of [...mergeTagIssues(doc), ...readabilityIssues(doc, THEMES[doc.theme])]) (d.level === "must-fix" ? must : warn)(d.code, d.text, d.blockId);

  for (const b of doc.blocks) {
    if (b.type === "design") for (const d of designIssues(b)) (d.level === "must-fix" ? must : warn)(d.code, d.text, b.id);
    if (b.type === "overlay") for (const d of overlayIssues(b)) (d.level === "must-fix" ? must : warn)(d.code, d.text, b.id);
    if (b.type === "columns") for (const d of columnsIssues(b)) (d.level === "must-fix" ? must : warn)(d.code, d.text, b.id);
    const sc = styleContrastIssue(b.style, THEMES[doc.theme]);
    if (sc) warn(sc.code, sc.text, b.id);
    if (b.type === "button" && (!b.label || !b.href)) must("button", "A button needs both words and a link.", b.id);
    if (b.type === "qr" && !b.src) must("qr", "A QR block has no code yet. Press Make QR.", b.id);
    if (b.type === "qr" && b.url && !/^https:\/\//i.test(b.url)) warn("qr-http", "Point QR codes at an https link.", b.id);
    if (b.type === "review" && b.quote && !b.name) warn("review-name", "Add the reviewer's first name (with their permission).", b.id);
    if (b.type === "countdown" && !b.endsAt) must("countdown", "A countdown needs an end date and time.", b.id);
    if (b.type === "countdown" && b.endsAt && Date.parse(b.endsAt) <= Date.now()) warn("countdown-ended", "This countdown has already ended; it will show 00:00:00:00.", b.id);
    if (b.type === "countdown") warn("countdown-outlook", "Outlook for Windows shows the countdown as a still picture (the time left when it is opened). The end date is printed under it.", b.id);
    if (b.type === "poll" && (!b.question || b.options.length < POLL_MIN_OPTIONS)) must("poll", `A poll needs a question and at least ${POLL_MIN_OPTIONS} answers.`, b.id);
    if (b.type === "poll" && b.href && !/^https?:\/\/([a-z0-9-]+\.)*greenwaymarijuana\.com(\/|$)/i.test(b.href)) warn("poll-link", "Poll answers can only be counted on our own site; they will open the home page.", b.id);
  }

  return {
    ok: !issues.some((i) => i.level === "must-fix"),
    htmlBytes,
    textBytes,
    imageBytes,
    imageCount: refs.length,
    totalBytes: htmlBytes + imageBytes,
    issues,
  };
}

// ── Compression plan ──────────────────────────────────────────────────────

export type CompressPlan =
  | { action: "skip"; reason: string }
  | { action: "compress"; format: "jpeg" | "png" | "gif"; maxWidth: number; quality: number; colours: number };

/**
 * What the server does with sharp for one image. Output is always JPEG, PNG
 * or GIF (every inbox shows those; Outlook for Windows does not show WebP).
 * `hasAlpha` keeps transparent pictures as PNG.
 */
export function planEmailCompress(i: { mime: string | null; bytes: number; width: number | null; displayWidth: number; hasAlpha?: boolean }): CompressPlan {
  const mime = (i.mime ?? "").toLowerCase();
  if (!/^image\/(jpeg|jpg|png|webp|gif|avif)$/.test(mime)) return { action: "skip", reason: "not a picture we can compress" };
  const maxWidth = Math.min(EMAIL_MAX_IMAGE_WIDTH, Math.max(600, Math.round(i.displayWidth * 2)));
  const gif = mime === "image/gif";
  const wide = (i.width ?? 0) > maxWidth;
  const heavy = i.bytes > (gif ? GIF_WARN_BYTES : IMAGE_WARN_BYTES);
  const badFormat = mime === "image/webp" || mime === "image/avif";
  if (!wide && !heavy && !badFormat) return { action: "skip", reason: "already light" };
  if (gif) return { action: "compress", format: "gif", maxWidth: Math.min(maxWidth, 600), quality: 0, colours: i.bytes > GIF_BLOCK_BYTES ? 64 : 128 };
  if (i.hasAlpha || mime === "image/png") return { action: "compress", format: "png", maxWidth, quality: 80, colours: 256 };
  return { action: "compress", format: "jpeg", maxWidth, quality: i.bytes > IMAGE_BLOCK_BYTES ? 72 : 80, colours: 0 };
}

/** Swap one image URL for another everywhere it is used in the canvas. */
export function replaceImageUrl(doc: CanvasDoc, from: string, to: string): CanvasDoc {
  return {
    ...doc,
    blocks: doc.blocks.map((b) => {
      if (b.type === "image" && b.src === from) return { ...b, src: to };
      if (b.type === "qr" && b.src === from) return { ...b, src: to };
      if (b.type === "design" && b.src === from) return { ...b, src: to };
      if (b.type === "overlay" && b.src === from) return { ...b, src: to };
      if (b.type === "columns") return { ...b, items: b.items.map((c) => (c.imageUrl === from ? { ...c, imageUrl: to } : c)) };
      if (b.type === "cards") return { ...b, cards: b.cards.map((c) => (c.imageUrl === from ? { ...c, imageUrl: to } : c)) };
      return b;
    }),
  };
}

// ── Fill from this week (no AI) ───────────────────────────────────────────

export type FeedPostLink = { title: string; slug: string; excerpt: string; category: string; imageUrl: string };

/**
 * Cards from the N-4 This-week feed and recent posts. Deals that failed the
 * below-cost check are held back (Q-22-8), exactly as the feed does.
 */
export function cardsFromFeed(kind: CardKind, feed: ThisWeekFeed, posts: FeedPostLink[], siteUrl: string): CanvasCard[] {
  const site = siteUrl.replace(/\/$/, "");
  const card = (title: string, text: string, href: string, cta: string, imageUrl = ""): CanvasCard => ({ title, text, imageUrl, imageAlt: imageUrl ? title : "", href, cta });
  switch (kind) {
    case "drops":
      return feed.freshDrops.slice(0, 6).map((g) => card(g.vendorName, `New in: ${g.types.map((t) => t.type).join(", ")}.`, `${site}/menu`, "See the menu"));
    case "vendor":
      return feed.newVendors.slice(0, 3).map((v) => card(v.name, "New on our shelves this week.", `${site}/menu`, "Shop the brand"));
    case "deals":
      return [...feed.runningNow, ...feed.comingUp, ...feed.vendorDays]
        .filter((d, i, all) => d.belowCost === 0 && all.findIndex((x) => x.id === d.id) === i)
        .slice(0, 6)
        .map((d) => card(d.title, `${d.offer}, ${d.when}.${d.bonusNote ? ` ${d.bonusNote}.` : ""}`, `${site}/specials`, "See the deal"));
    case "blog":
      return posts.filter((p) => p.category !== "CULTURE").slice(0, 3).map((p) => card(p.title, p.excerpt, `${site}/blog/${p.slug}`, "Read more", p.imageUrl));
    case "culture":
      return posts.filter((p) => p.category === "CULTURE").slice(0, 1).map((p) => card(p.title, p.excerpt, `${site}/blog/${p.slug}`, "Read the story", p.imageUrl));
    default:
      return [];
  }
}

/** Only public https hosts are fetched for the size check (no local or private addresses). */
export function isProbeableUrl(url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.username || u.password) return false;
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) return false;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h) || h.includes(":")) return false;
  return true;
}

// ── Self-test ─────────────────────────────────────────────────────────────

export function __runNewsletterCanvasCoreTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (name: string, cond: boolean) => {
    if (cond) passed++;
    else {
      failed++;
      console.log(`FAIL newsletter-canvas-core: ${name}`);
    }
  };
  const o: RenderOpts = {
    businessName: "Greenway Marijuana",
    address: "4851 Geiger Rd SE, Port Orchard, WA 98367",
    siteUrl: "https://www.greenwaymarijuana.com",
    hours: "Open daily, 8:00 am to 11:00 pm",
    unsubscribeUrl: "https://www.greenwaymarijuana.com/unsubscribe?token=abc",
    webUrl: "https://www.greenwaymarijuana.com/blog/week-1",
    campaign: "week-1",
  };

  // cleaning
  ok("href: javascript dropped", safeHref("javascript:alert(1)") === "");
  ok("href: https kept", safeHref("https://x.example/a") === "https://x.example/a");
  ok("href: mailto kept", safeHref("mailto:a@b.co") === "mailto:a@b.co");
  ok("href: tel kept", safeHref("tel:+13604436988") === "tel:+13604436988");
  ok("img: data uri dropped", safeImageSrc("data:image/png;base64,AAA") === "");
  ok("block: unknown type dropped", cleanBlock({ type: "script" }) === null);
  const h = cleanBlock({ type: "headline", text: "Hi", size: 99 });
  ok("block: headline size clamped", h?.type === "headline" && h.size === CANVAS_FONT_PX.headlineMax);
  const n = normalizeCanvas({ subject: "S", blocks: [{ id: "a", type: "divider" }, { id: "a", type: "divider" }, { type: "nope" }] });
  ok("normalize: unknown dropped", n.blocks.length === 2);
  ok("normalize: ids unique", n.blocks[0].id !== n.blocks[1].id);
  ok("normalize: theme default", n.theme === "dark" && n.useForEmail === true);
  ok("normalize: garbage", normalizeCanvas("x").blocks.length === 0);
  ok("normalize: block cap", normalizeCanvas({ blocks: Array.from({ length: 90 }, () => ({ type: "divider" })) }).blocks.length === CANVAS_MAX_BLOCKS);
  const cards = cleanBlock({ type: "cards", kind: "deals", cards: [{ title: "A", href: "javascript:x" }, {}, ...Array.from({ length: 20 }, () => ({ title: "x" }))] });
  ok("cards: empty dropped and capped", cards?.type === "cards" && cards.cards.length === CANVAS_MAX_CARDS);
  ok("cards: bad link dropped", cards?.type === "cards" && cards.cards[0].href === "");
  ok("cards: heading default", cards?.type === "cards" && cards.heading === "Deals");
  ok("starter: sections", starterCanvas("Week 1").blocks.map((b) => b.id).join(",") === "header,headline,intro,drops,vendor,deals,blog,culture,hours");
  ok("blank: button", blankBlock("button", "x").type === "button");
  const mv = moveBlock(starterCanvas("x").blocks, "headline", -1);
  ok("move: up", mv[0].id === "headline");
  ok("move: edge", moveBlock(mv, "headline", -1) === mv);

  // links
  ok("utm: own site", withUtm("https://www.greenwaymarijuana.com/menu", "www.greenwaymarijuana.com", "w1", "b1").includes("utm_source=newsletter"));
  ok("utm: other site untouched", withUtm("https://google.com/x", "www.greenwaymarijuana.com", "w1", "b1") === "https://google.com/x");
  ok("utm: keeps existing", withUtm("https://greenwaymarijuana.com/?utm_source=ig", "www.greenwaymarijuana.com", "w", "b").includes("utm_source=ig"));
  ok("inline: link", inlineHtml("see [menu](https://x.example/m)", "#0f0", (x) => x).includes('<a href="https://x.example/m"'));
  ok("inline: escapes", inlineHtml("<b>x</b>", "#0f0", (x) => x) === "&lt;b&gt;x&lt;/b&gt;");
  ok("inline: bad link is text", !inlineHtml("[x](javascript:alert(1))", "#0f0", (x) => x).includes("<a"));
  ok("inline: bold", inlineHtml("**hi**", "#0f0", (x) => x) === "<strong>hi</strong>");
  ok("inlineText", inlineText("see [menu](https://x.example/m) **now**") === "see menu (https://x.example/m) now");

  // render
  const doc = normalizeCanvas({
    subject: "Greenway: week 1",
    preheader: "Fresh drops inside",
    blocks: [
      { id: "h", type: "header", tagline: "Newsletter" },
      { id: "t", type: "headline", text: "Week <1>", size: 30 },
      { id: "b", type: "button", label: "Shop", href: "https://www.greenwaymarijuana.com/menu" },
      { id: "i", type: "image", src: "https://cdn.example/a.jpg", alt: "", width: 600 },
      { id: "c", type: "cards", kind: "drops", columns: 2, cards: [{ title: "One", imageUrl: "https://cdn.example/b.png" }, { title: "Two" }, { title: "Three" }] },
      { id: "q", type: "qr", url: "https://www.greenwaymarijuana.com/deals", src: "" },
    ],
  });
  const html = renderCanvasEmail(doc, o);
  const text = canvasPlainText(doc, o);
  ok("render: warnings", hasAllWarnings(html));
  ok("render: escaped headline", html.includes("Week &lt;1&gt;"));
  ok("render: unsubscribe", html.includes("unsubscribe?token=abc"));
  ok("render: preheader", html.includes("Fresh drops inside"));
  ok("render: utm on button", html.includes("utm_content=b"));
  ok("render: 2 columns", (html.match(/class="gw-col"/g) ?? []).length === 4);
  ok("render: no script", !/<script/i.test(html));
  ok("render: warnings size ok", warningsSizeOk(EMAIL_FONT_PX.warnings, largestFontPx(html)));
  ok("render: web link", html.includes("View in your browser"));
  ok("render: sample unsubscribe on preview", renderCanvasEmail(doc, { ...o, unsubscribeUrl: null }).includes("sample-0000"));
  ok("text: warnings", text.includes("For use only by adults 21 and older"));
  ok("text: button with utm", /Shop: https:\/\/www\.greenwaymarijuana\.com\/menu\?utm_source=newsletter/.test(text));
  ok("text: unsubscribe", text.includes("Unsubscribe: https://www.greenwaymarijuana.com/unsubscribe?token=abc"));
  ok("text: cards", text.includes("FRESH DROPS") && text.includes("- Three"));

  // check
  const c1 = checkCanvas(doc, html, text);
  ok("check: qr without code is must-fix", c1.issues.some((i) => i.code === "qr" && i.level === "must-fix"));
  ok("check: alt heads-up", c1.issues.some((i) => i.code === "alt"));
  ok("check: not ok", !c1.ok);
  ok("check: image count", c1.imageCount === 2);
  const fixed = normalizeCanvas({ ...doc, blocks: doc.blocks.filter((b) => b.type !== "qr").map((b) => (b.type === "image" ? { ...b, alt: "Store" } : b)) });
  const fh = renderCanvasEmail(fixed, o);
  const c2 = checkCanvas(fixed, fh, canvasPlainText(fixed, o));
  ok("check: clean doc ok", c2.ok);
  const big = fh.replace("</body>", `${"x".repeat(GMAIL_CLIP_BYTES)}</body>`);
  ok("check: clip", checkCanvas(fixed, big, "").issues.some((i) => i.code === "clip" && i.level === "must-fix"));
  const near = fh.replace("</body>", `${"x".repeat(SAFE_HTML_BYTES)}</body>`);
  ok("check: near clip", checkCanvas(fixed, near, "").issues.some((i) => i.code === "near-clip"));
  ok("check: missing warnings", checkCanvas(fixed, "<p>hi</p>", "").issues.some((i) => i.code === "warnings"));
  ok("check: missing unsubscribe", checkCanvas(fixed, "<p>hi</p>", "").issues.some((i) => i.code === "unsubscribe"));
  ok("check: script", checkCanvas(fixed, fh + "<script>x</script>", "").issues.some((i) => i.code === "unsafe"));
  const imgs = new Map<string, ImageInfo>([
    ["https://cdn.example/a.jpg", { bytes: 2_000_000, mime: "image/jpeg", width: 4000 }],
    ["https://cdn.example/b.png", { bytes: 400_000, mime: "image/webp", width: 800 }],
  ]);
  const c3 = checkCanvas(fixed, fh, "", imgs);
  ok("check: heavy image must-fix", c3.issues.some((i) => i.code === "image-heavy" && i.blockId === "i"));
  ok("check: wide image", c3.issues.some((i) => i.code === "image-wide"));
  ok("check: webp heads-up", c3.issues.some((i) => i.code === "webp"));
  ok("check: weight warn", c3.issues.some((i) => i.code === "image-weight" && i.blockId === "c"));
  ok("check: image bytes", c3.imageBytes === 2_400_000 && c3.totalBytes === c3.htmlBytes + 2_400_000);
  ok("check: missing image", checkCanvas(fixed, fh, "", new Map([["https://cdn.example/a.jpg", { bytes: null, mime: null, width: null, error: "404" }]])).issues.some((i) => i.code === "image-missing"));
  ok("check: gif allowance", !checkCanvas(fixed, fh, "", new Map([["https://cdn.example/a.jpg", { bytes: 2_000_000, mime: "image/gif", width: 600 }]])).issues.some((i) => i.code === "image-heavy"));
  ok("check: http image", checkCanvas(normalizeCanvas({ subject: "s", blocks: [{ type: "image", src: "http://x.example/a.jpg", alt: "a" }] }), fh, "").issues.some((i) => i.code === "image-http"));
  ok("check: empty", checkCanvas(normalizeCanvas({}), fh, "").issues.some((i) => i.code === "empty"));
  ok("check: no subject", checkCanvas(normalizeCanvas({ blocks: [{ type: "divider" }] }), fh, "").issues.some((i) => i.code === "subject"));

  // compress
  const p1 = planEmailCompress({ mime: "image/jpeg", bytes: 2_000_000, width: 4000, displayWidth: 600 });
  ok("plan: jpeg big", p1.action === "compress" && p1.format === "jpeg" && p1.maxWidth === 1200 && p1.quality === 72);
  ok("plan: light skip", planEmailCompress({ mime: "image/jpeg", bytes: 100_000, width: 600, displayWidth: 600 }).action === "skip");
  const p2 = planEmailCompress({ mime: "image/webp", bytes: 50_000, width: 600, displayWidth: 266 });
  ok("plan: webp converted", p2.action === "compress" && p2.format === "jpeg" && p2.maxWidth === 600);
  const p3 = planEmailCompress({ mime: "image/webp", bytes: 50_000, width: 600, displayWidth: 266, hasAlpha: true });
  ok("plan: alpha keeps png", p3.action === "compress" && p3.format === "png");
  const p4 = planEmailCompress({ mime: "image/gif", bytes: 4_000_000, width: 800, displayWidth: 600 });
  ok("plan: gif", p4.action === "compress" && p4.format === "gif" && p4.colours === 64 && p4.maxWidth === 600);
  ok("plan: pdf skip", planEmailCompress({ mime: "application/pdf", bytes: 9e6, width: null, displayWidth: 600 }).action === "skip");
  const r = replaceImageUrl(fixed, "https://cdn.example/b.png", "https://cdn.example/b2.png");
  ok("replace: card image", imagesIn(r).some((x) => x.url === "https://cdn.example/b2.png"));
  ok("setting key", canvasSettingKey("p1") === "newsletter_canvas:p1");

  // fill from the week
  const feed: ThisWeekFeed = {
    fromDay: "2026-11-09",
    toDay: "2026-11-15",
    newVendors: [{ id: "v1", name: "Cedar Farms", addedOn: "2026-11-10" }],
    freshDrops: [{ vendorId: "v1", vendorName: "Cedar Farms", types: [{ type: "Flower", lots: 2 }, { type: "Pre-roll", lots: 1 }], lots: 3 }],
    freshLotCount: 3,
    runningNow: [
      { id: "p1", title: "Flower Friday", when: "Fridays", offer: "20% off", bonusNote: null, markdown: false, belowCost: 0 },
      { id: "p2", title: "Too Deep", when: "all month", offer: "$5.50 off", bonusNote: null, markdown: false, belowCost: 2 },
    ],
    comingUp: [],
    vendorDays: [{ id: "p1", title: "Flower Friday", when: "Fridays", offer: "20% off", bonusNote: null, markdown: false, belowCost: 0 }],
    calendar: [],
  };
  const posts: FeedPostLink[] = [
    { title: "Rosin 101", slug: "rosin-101", excerpt: "How rosin is made.", category: "PRODUCTS", imageUrl: "https://cdn.example/r.jpg" },
    { title: "WSLCB update", slug: "wslcb", excerpt: "New rule.", category: "CULTURE", imageUrl: "" },
  ];
  const site = "https://www.greenwaymarijuana.com";
  ok("feed: drops", cardsFromFeed("drops", feed, posts, site)[0].text === "New in: Flower, Pre-roll.");
  ok("feed: vendor", cardsFromFeed("vendor", feed, posts, site)[0].title === "Cedar Farms");
  const deals = cardsFromFeed("deals", feed, posts, site);
  ok("feed: below-cost deal held back, no duplicates", deals.length === 1 && deals[0].title === "Flower Friday");
  ok("feed: blog skips culture", cardsFromFeed("blog", feed, posts, site).map((c) => c.title).join() === "Rosin 101");
  ok("feed: blog image + alt", cardsFromFeed("blog", feed, posts, site)[0].imageAlt === "Rosin 101");
  ok("feed: culture", cardsFromFeed("culture", feed, posts, site)[0].href === `${site}/blog/wslcb`);
  ok("feed: custom empty", cardsFromFeed("custom", feed, posts, site).length === 0);
  ok("probe: https host", isProbeableUrl("https://abc.supabase.co/storage/v1/object/public/media/x.jpg"));
  ok("probe: http refused", !isProbeableUrl("http://abc.example/x.jpg"));
  ok("probe: localhost refused", !isProbeableUrl("https://localhost/x"));
  ok("probe: ip refused", !isProbeableUrl("https://169.254.169.254/latest"));
  ok("probe: ipv6 refused", !isProbeableUrl("https://[::1]/x"));
  ok("probe: userinfo refused", !isProbeableUrl("https://a:b@x.example/x"));
  // N-8c: countdown + poll
  const mc = normalizeCanvas({ subject: "s", blocks: [{ id: "cd", type: "countdown", endsAt: "2027-01-01T08:00:00Z", label: "Sale ends" }, { id: "pl", type: "poll", question: "Next drop?", options: ["Gummies", "Pre-rolls", " ", ""], href: "https://evil.example/" }] });
  ok("countdown clean", mc.blocks[0].type === "countdown" && mc.blocks[0].endsAt === "2027-01-01T08:00:00.000Z");
  ok("poll options clean", mc.blocks[1].type === "poll" && mc.blocks[1].options.length === 2);
  const mh = renderCanvasEmail(mc, o);
  const mt = canvasPlainText(mc, o);
  ok("countdown img", mh.includes("/api/newsletter/countdown?e=1798790400&amp;th=d"));
  ok("poll votes tagged on our site", mh.includes("utm_content=pl-o1") && mh.includes("utm_content=pl-o2") && !mh.includes("evil.example"));
  ok("poll text part", mt.includes("QUICK POLL: Next drop?") && mt.includes("utm_content=pl-o2"));
  ok("countdown bad date must-fix", checkCanvas(normalizeCanvas({ subject: "s", blocks: [{ type: "countdown", endsAt: "x" }] }), mh, mt).issues.some((i) => i.code === "countdown" && i.level === "must-fix"));
  ok("poll needs 2 answers", checkCanvas(normalizeCanvas({ subject: "s", blocks: [{ type: "poll", question: "q", options: ["a"] }] }), mh, mt).issues.some((i) => i.code === "poll"));
  ok("blank poll + countdown are valid", blankBlock("poll").type === "poll" && blankBlock("countdown").type === "countdown" && Date.parse((blankBlock("countdown") as { endsAt: string }).endsAt) > Date.now());
  // D243 E-1: the brand frame wraps the body
  const e1d = starterCanvas("Week 1");
  const e1o: RenderOpts = { ...o, frame: defaultFrame(), issue: { number: 7, date: "2026-06-07" }, phone: "360-BUY-WEED", phoneHref: "tel:+13604436988" };
  const e1h = renderCanvasEmail(e1d, e1o);
  const e1t = canvasPlainText(e1d, e1o);
  ok("frame: header once", e1h.split('data-gw-frame="header"').length === 2);
  ok("frame: old header section hidden", !e1h.includes(">Newsletter</p>"));
  ok("frame: footer has warnings + unsubscribe", e1h.includes('data-gw-frame="footer"') && e1h.includes('data-gw-unsubscribe="1" href="https://www.greenwaymarijuana.com/unsubscribe?token=abc"'));
  ok("frame: issue in text part", e1t.includes("Issue 7") && e1t.includes("Keep out of the reach of children."));
  ok("frame: check passes compliance", !checkCanvas(e1d, e1h, e1t).issues.some((i) => ["warnings", "warnings-size", "unsubscribe"].includes(i.code)));
  const e1off = renderCanvasEmail(e1d, { ...e1o, frame: { ...defaultFrame(), enabled: false } });
  ok("frame off: old look", !e1off.includes("data-gw-frame") && e1off.includes('data-gw-footer="fixed"'));
  ok("frame null: same as before", renderCanvasEmail(e1d, o) === renderCanvasEmail(e1d, { ...o, frame: null }));
  // D243 E-2: design sections
  const e2b = blankBlock("design", "dz");
  ok("design: blank block", e2b.type === "design" && e2b.design.enabled && e2b.src === "");
  const e2d = normalizeCanvas({ subject: "S", preheader: "P", blocks: [{ ...e2b, src: "https://x.supabase.co/storage/v1/object/public/media/d.png", w: 1200, h: 600, alt: "Weekly look", href: "https://www.greenwaymarijuana.com/menu", products: [{ id: "p1", name: "Blue Dream", brand: "Fairwinds", priceCents: 2500, href: "https://www.greenwaymarijuana.com/menu/products/p1" }] }] });
  const e2h = renderCanvasEmail(e2d, o);
  ok("design: picture in email", e2h.includes('data-gw-design="dz"') && e2h.includes('alt="Weekly look"'));
  ok("design: utm on picture link", e2h.includes("utm_content=dz"));
  ok("design: live price row", e2h.includes("$25.00") && e2h.includes('data-gw-live="products"'));
  ok("design: plain text", canvasPlainText(e2d, o).includes("[Weekly look]") && canvasPlainText(e2d, o).includes("Blue Dream (Fairwinds) $25.00"));
  ok("design: pending placeholder only on previews", !renderCanvasEmail(normalizeCanvas({ subject: "S", blocks: [e2b] }), { ...o, pendingDesigns: false }).includes("picture not made yet") && renderCanvasEmail(normalizeCanvas({ subject: "S", blocks: [e2b] }), { ...o, pendingDesigns: true }).includes("picture not made yet"));
  ok("design: image ref", imagesIn(e2d).some((r) => r.role === "design" && r.displayWidth === 600));
  const e2c = checkCanvas(e2d, e2h, canvasPlainText(e2d, o));
  ok("design: stale picture is a must-fix", e2c.issues.some((i) => i.code === "design-stale" && i.blockId === "dz"));
  ok("design: none until made", !renderCanvasEmail(normalizeCanvas({ blocks: [e2b] }), o).includes("data-gw-design"));
  ok("design: replace url", (replaceImageUrl(e2d, "https://x.supabase.co/storage/v1/object/public/media/d.png", "https://y.example/e.png").blocks[0] as { src: string }).src === "https://y.example/e.png");
  ok("design: old canvases unchanged", renderCanvasEmail(e1d, o) === renderCanvasEmail(normalizeCanvas(JSON.parse(JSON.stringify(e1d))), o));
  // D243 E-3: columns, picture with words, section styles, placeholders, preview markers
  const e3 = normalizeCanvas({
    subject: "S",
    preheader: "P",
    blocks: [
      { id: "ov", type: "overlay", src: "https://x.example/hero.jpg", alt: "Store front", heading: "Big week", text: "New **drops**", label: "Shop", href: "https://www.greenwaymarijuana.com/menu", shade: 50 },
      { id: "co", type: "columns", items: [{ title: "A", text: "a", imageUrl: "https://x.example/a.jpg", imageAlt: "A pic" }, { title: "B", text: "b" }, { title: "C", text: "c" }] },
      { id: "st", type: "text", text: "Styled", align: "left", style: { bg: "#ffffff", pad: "l", round: true } },
      { id: "pl", type: "text", text: "Plain", align: "left", style: { bg: "", text: "", accent: "", pad: "none", round: false, border: false } },
    ],
  });
  ok("e3: overlay kept", e3.blocks[0].type === "overlay");
  ok("e3: columns kept (3)", e3.blocks[1].type === "columns" && e3.blocks[1].items.length === 3);
  ok("e3: style kept", e3.blocks[2].style?.bg === "#ffffff" && e3.blocks[2].style?.pad === "l");
  ok("e3: plain style dropped", e3.blocks[3].style === undefined);
  const e3h = renderCanvasEmail(e3, o);
  ok("e3: overlay rendered", e3h.includes("data-gw-overlay") && e3h.includes("utm_content=ov"));
  ok("e3: columns stack class", (e3h.match(/class="gw-col" width="33%"/g) ?? []).length === 3);
  ok("e3: styled section wrapped", e3h.includes('data-gw-style="1"') && e3h.includes('bgcolor="#ffffff"'));
  ok("e3: styled words switch to dark ink", /color:#000000;font-size:15px[^>]*>Styled/.test(e3h));
  ok("e3: no preview markers when sending", !e3h.includes("data-gw-block"));
  const e3p = renderCanvasEmail(e3, { ...o, markBlocks: true });
  ok("e3: preview markers", e3p.includes('data-gw-block="ov"') && e3p.includes('data-gw-block="co"'));
  const e3t = canvasPlainText(e3, o);
  ok("e3: plain text", e3t.includes("Big week") && e3t.includes("- A: a") && e3t.includes("New drops"));
  ok("e3: image refs", imagesIn(e3).some((r) => r.role === "overlay") && imagesIn(e3).some((r) => r.role === "column" && r.displayWidth === 170));
  const e3c = checkCanvas(e3, e3h, e3t);
  ok("e3: overlay outlook heads-up", e3c.issues.some((i) => i.code === "overlay-outlook" && i.blockId === "ov"));
  ok("e3: no placeholder issue", !e3c.issues.some((i) => i.code === "placeholder"));
  const e3r = { ...e3, subject: `${TEMPLATE_PLACEHOLDER} the sale` };
  ok("e3: placeholder is a must-fix", checkCanvas(e3r, e3h, e3t).issues.some((i) => i.code === "placeholder" && i.level === "must-fix"));
  const lowc = normalizeCanvas({ subject: "S", blocks: [{ id: "lc", type: "text", text: "x", style: { bg: "#777777", text: "#888888" } }] });
  ok("e3: contrast heads-up", checkCanvas(lowc, renderCanvasEmail(lowc, o), "").issues.some((i) => i.code === "style-contrast" && i.blockId === "lc"));
  const e3x = replaceImageUrl(e3, "https://x.example/a.jpg", "https://x.example/a2.jpg");
  ok("e3: replace column image", imagesIn(e3x).some((r) => r.url === "https://x.example/a2.jpg"));
  ok("e3: replace overlay image", (replaceImageUrl(e3, "https://x.example/hero.jpg", "https://x.example/h2.jpg").blocks[0] as { src: string }).src === "https://x.example/h2.jpg");
  ok("e3: blank overlay", blankBlock("overlay", "bo").type === "overlay");
  ok("e3: blank columns", (() => { const b = blankBlock("columns", "bc"); return b.type === "columns" && b.items.length === 2; })());
  ok("e3: old canvases byte for byte", renderCanvasEmail(e2d, o) === renderCanvasEmail(normalizeCanvas(JSON.parse(JSON.stringify(e2d))), o) && !renderCanvasEmail(e2d, o).includes("data-gw-style"));
  return { passed, failed };
}
