/**
 * src/lib/printing/brother-raster-core.ts — D289
 *
 * Owner: "is it possible to have the back office set the settings for the
 * size? I dont like that I have to change the size inside 'print for system
 * dialog' ... make sure any other advanced setting we can take advantage of
 * using this new method is included."
 *
 * Direct printing to the Brother QL-1110NWB(C) with its own raster language
 * over the network (raw port 9100), relayed by the shop Raspberry Pi. The
 * back office sends the exact tape/label size, length, cut mode and quality
 * with every job, so no driver paper size is involved at all.
 *
 * Pure (no DOM, no Node APIs): runs in the browser (rasterise + encode the
 * label) and on the server (validate + assemble the job the Pi pipes to the
 * printer). Self-tests: __runBrotherRasterTests().
 *
 * Sources (all verified against the documents, not memory):
 *  - Brother "Software Developer's Manual — Raster Command Reference,
 *    QL-1100/1110NWB/1115NWB" v1.00:
 *    https://download.brother.com/welcome/docp100366/cv_ql1100_eng_raster_100.pdf
 *    2.3.2 page sizes (print-area dots, length offsets), 2.3.3 feed amount
 *    (continuous 35–1500 dots, die-cut 0), 2.3.4 min length 301 dots,
 *    2.3.5 pins (1296 pins, 162 bytes/line, left/print/right pins),
 *    4. commands: invalidate, ESC @, ESC i a, ESC i z, ESC i M, ESC i A,
 *    ESC i K (cut at end bit 4, 600 dpi bit 7), ESC i d, M 02 (TIFF/PackBits),
 *    g / Z raster lines, FF / Control-Z; ESC i S 32-byte status table.
 *  - pklaus/brother_ql (field-tested open-source driver, QL-1110NWB listed):
 *    https://github.com/pklaus/brother_ql — labels.py (right offsets = label
 *    offset_r + model additional_offset_r 44), raster.py (FLIP_LEFT_RIGHT,
 *    flag byte 0x80|type|width|length|quality<<6, 'g 00 n' lines).
 *    Where Brother's pin table does not add up to 1296 (the 62 mm rows) we use
 *    brother_ql's right offset (56); everywhere else Brother's table.
 */

import type { LabelStock } from "@/lib/printing/label-stock-core";

export const BROTHER_DPI = 300;
export const HEAD_PINS = 1296;
export const ROW_BYTES = 162;
/** Brother 2.3.3: continuous tape feed margin, each end (3 mm). */
export const CONTINUOUS_FEED_DOTS = 35;
/** Brother 2.3.4: shortest continuous label (25.4 mm), taken as the whole cut piece. */
export const CONTINUOUS_MIN_DOTS = 301;
export const CONTINUOUS_MAX_DOTS = 35434;
/** Brother 4. "Invalidate": NULLs that clear a half-sent job before ESC @. */
export const INVALIDATE_BYTES = 350;
export const MAX_COPIES = 500;
export const MAX_CUT_EVERY = 255;
/** Hard ceiling on one job's raster payload (base64 ≈ 3.3 MB, under Vercel's 4.5 MB request cap). */
export const MAX_JOB_RASTER_BYTES = 2_500_000;

export type BrotherForm = "continuous" | "die-cut";

export type BrotherMedia = {
  key: string;
  form: BrotherForm;
  round: boolean;
  /** ESC i z n3 (media width mm, as the printer reports it). */
  widthMm: number;
  /** ESC i z n4 (die-cut length mm; 0 for continuous). */
  lengthMm: number;
  /** Printable dots across the head. */
  printDots: number;
  /** Unused pins from pin 0 to the print area (see raster.py FLIP_LEFT_RIGHT). */
  rightPins: number;
  /** Whole label width in dots (print area + both width offsets). */
  fullWidthDots: number;
  /** Die-cut only: whole label length and printable length in dots. */
  fullLengthDots: number;
  printLengthDots: number;
};

const cont = (key: string, widthMm: number, fullWidthDots: number, printDots: number, rightPins: number): BrotherMedia => ({
  key, form: "continuous", round: false, widthMm, lengthMm: 0, printDots, rightPins, fullWidthDots, fullLengthDots: 0, printLengthDots: 0,
});
const die = (key: string, widthMm: number, lengthMm: number, full: [number, number], print: [number, number], rightPins: number, round = false): BrotherMedia => ({
  key, form: "die-cut", round, widthMm, lengthMm, printDots: print[0], rightPins, fullWidthDots: full[0], fullLengthDots: full[1], printLengthDots: print[1],
});

/** Every tape and label the QL-1110NWB accepts (Brother 2.3.2 / 2.3.5). */
export const BROTHER_MEDIA: BrotherMedia[] = [
  cont("c12", 12, 142, 106, 74),
  cont("c29", 29, 342, 306, 50),
  cont("c38", 38, 449, 413, 56),
  cont("c50", 50, 590, 554, 56),
  cont("c54", 54, 636, 590, 44),
  cont("c62", 62, 732, 696, 56),
  cont("c102", 102, 1200, 1164, 56),
  cont("c103", 104, 1224, 1200, 38),
  die("d17x54", 17, 54, [201, 636], [165, 566], 44),
  die("d17x87", 17, 87, [201, 1026], [165, 956], 44),
  die("d23x23", 23, 23, [272, 272], [236, 202], 85),
  die("d29x42", 29, 42, [342, 495], [306, 425], 50),
  die("d29x90", 29, 90, [342, 1061], [306, 991], 50),
  die("d38x90", 38, 90, [449, 1061], [413, 991], 56),
  die("d39x48", 39, 48, [461, 565], [425, 495], 50),
  die("d52x29", 52, 29, [614, 341], [578, 271], 44),
  die("d60x86", 60, 87, [708, 1024], [672, 954], 68),
  die("d62x29", 62, 29, [732, 341], [696, 271], 56),
  die("d62x100", 62, 100, [732, 1179], [696, 1109], 56),
  die("d102x51", 102, 51, [1200, 596], [1164, 526], 56),
  die("d102x152", 102, 152, [1200, 1804], [1164, 1660], 56),
  die("d103x164", 104, 164, [1224, 1941], [1200, 1822], 38),
  die("r12", 12, 12, [142, 142], [94, 94], 156, true),
  die("r24", 24, 24, [284, 284], [236, 236], 85, true),
  die("r58", 58, 58, [688, 688], [618, 618], 94, true),
];

export function mediaByKey(key: string | null | undefined): BrotherMedia | null {
  return BROTHER_MEDIA.find((m) => m.key === key) ?? null;
}

const mm = (inches: number) => Math.round(inches * 25.4);
/** 101.6 mm rolls are "102", 103.6 mm are "103" (reported as 104). */
const widthKey = (inches: number) => {
  const w = inches * 25.4;
  if (Math.abs(w - 103.6) < 0.8) return 104;
  if (Math.abs(w - 101.6) < 0.8) return 102;
  return mm(inches);
};

export type MediaMatch = { ok: true; media: BrotherMedia } | { ok: false; error: string };

/** Which Brother media a Label Studio stock is (custom sizes can't be sent direct). */
export function mediaForStock(stock: LabelStock): MediaMatch {
  if (stock.vendor !== "brother") {
    return { ok: false, error: "Direct printing needs a Brother DK size. Custom sizes still print through the browser dialog." };
  }
  const w = widthKey(stock.acrossIn);
  if (stock.form === "continuous") {
    const m = BROTHER_MEDIA.find((x) => x.form === "continuous" && x.widthMm === w);
    return m ? { ok: true, media: m } : { ok: false, error: `The Brother has no ${w} mm continuous tape.` };
  }
  const l = mm(stock.feedIn);
  const round = stock.shape === "circle";
  const m = BROTHER_MEDIA.find(
    (x) => x.form === "die-cut" && x.round === round && x.widthMm === w && Math.abs(x.lengthMm - l) <= 1,
  );
  return m ? { ok: true, media: m } : { ok: false, error: `No Brother die-cut label is ${w} × ${l} mm.` };
}

export type RasterGeometry = {
  /** Canvas the browser draws: print-area dots across × raster lines along. */
  widthDots: number;
  lines: number;
  /** Where the print area sits inside the whole label, in dots (300 dpi both ways). */
  offsetXDots: number;
  offsetYDots: number;
  /** Whole label in dots, the size the label SVG is drawn at before cropping. */
  fullWidthDots: number;
  fullLengthDots: number;
  /** 2 when printing 600 dpi along the feed (ESC i K bit 7). */
  yScale: 1 | 2;
  /** Blank lines added so a short continuous piece reaches Brother's minimum. */
  padLines: number;
};

/** Raster canvas for a label: the print area only, at the printer's own dot grid. */
export function rasterGeometry(media: BrotherMedia, feedIn: number, hiRes = false): RasterGeometry {
  const yScale: 1 | 2 = hiRes ? 2 : 1;
  const offsetXDots = Math.floor((media.fullWidthDots - media.printDots) / 2);
  if (media.form === "die-cut") {
    const offsetYDots = Math.floor((media.fullLengthDots - media.printLengthDots) / 2);
    return { widthDots: media.printDots, lines: media.printLengthDots * yScale, offsetXDots, offsetYDots, fullWidthDots: media.fullWidthDots, fullLengthDots: media.fullLengthDots, yScale, padLines: 0 };
  }
  const full = Math.max(1, Math.round(feedIn * BROTHER_DPI));
  const clamped = Math.min(CONTINUOUS_MAX_DOTS, full);
  const art = Math.max(0, clamped - 2 * CONTINUOUS_FEED_DOTS);
  const need = Math.max(0, CONTINUOUS_MIN_DOTS - 2 * CONTINUOUS_FEED_DOTS - art);
  return { widthDots: media.printDots, lines: (art + need) * yScale, offsetXDots, offsetYDots: CONTINUOUS_FEED_DOTS, fullWidthDots: media.fullWidthDots, fullLengthDots: clamped, yScale, padLines: need * yScale };
}

/**
 * One print-area row (1 = black, `printDots` long) → the 162-byte head line.
 * Brother/brother_ql: the image is mirrored onto the head, so the label's
 * left edge lands on pin rightPins + printDots − 1 and its right edge on pin
 * rightPins. Pin p = bit (7 − p mod 8) of byte p >> 3.
 */
export function packHeadRow(row: ArrayLike<number>, media: BrotherMedia): Uint8Array {
  const out = new Uint8Array(ROW_BYTES);
  const n = Math.min(row.length, media.printDots);
  for (let c = 0; c < n; c++) {
    if (!row[c]) continue;
    const pin = media.rightPins + media.printDots - 1 - c;
    out[pin >> 3] |= 0x80 >> (pin & 7);
  }
  return out;
}

/** TIFF PackBits (Brother "M 02"): runs as (1−n, byte), literals as (n−1, bytes). */
export function packBits(data: Uint8Array): Uint8Array {
  const out: number[] = [];
  let i = 0;
  while (i < data.length) {
    let run = 1;
    while (i + run < data.length && run < 128 && data[i + run] === data[i]) run++;
    if (run >= 2) {
      out.push((257 - run) & 0xff, data[i]);
      i += run;
      continue;
    }
    const start = i;
    let lit = 0;
    while (i < data.length && lit < 128) {
      if (i + 1 < data.length && data[i + 1] === data[i]) break;
      i++;
      lit++;
    }
    out.push(lit - 1);
    for (let k = start; k < start + lit; k++) out.push(data[k]);
  }
  return Uint8Array.from(out);
}

export function unpackBits(data: Uint8Array): Uint8Array | null {
  const out: number[] = [];
  let i = 0;
  while (i < data.length) {
    const h = data[i++];
    if (h < 128) {
      const n = h + 1;
      if (i + n > data.length) return null;
      for (let k = 0; k < n; k++) out.push(data[i + k]);
      i += n;
    } else if (h > 128) {
      if (i >= data.length) return null;
      const n = 257 - h;
      for (let k = 0; k < n; k++) out.push(data[i]);
      i++;
    }
  }
  return Uint8Array.from(out);
}

export type Bitmap = { width: number; height: number; /** 1 byte per dot, 1 = black. */ data: Uint8Array };

/**
 * Test label: a 3-dot border round the printable area, both diagonals and a
 * centre checkerboard. Shows at a glance that the size, the edges and the
 * cut position are right for the loaded roll.
 */
export function testPatternBitmap(g: Pick<RasterGeometry, "widthDots" | "lines">): Bitmap {
  const w = g.widthDots;
  const h = g.lines;
  const data = new Uint8Array(w * h);
  const set = (x: number, y: number) => {
    if (x >= 0 && x < w && y >= 0 && y < h) data[y * w + x] = 1;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x < 3 || y < 3 || x >= w - 3 || y >= h - 3) set(x, y);
    }
    const dx = Math.round((y * (w - 1)) / Math.max(1, h - 1));
    for (let t = -1; t <= 1; t++) {
      set(dx + t, y);
      set(w - 1 - dx + t, y);
    }
  }
  const cs = Math.max(8, Math.round(Math.min(w, h) / 12));
  const cx = Math.floor(w / 2 - cs * 2);
  const cy = Math.floor(h / 2 - cs * 2);
  for (let y = 0; y < cs * 4; y++) {
    for (let x = 0; x < cs * 4; x++) {
      if ((Math.floor(x / cs) + Math.floor(y / cs)) % 2 === 0) set(cx + x, cy + y);
    }
  }
  return { width: w, height: h, data };
}

/**
 * A print-area bitmap (geometry.widthDots × geometry.lines) → the raster lines
 * of one page: "Z" for an empty line, else "g 00 n" + PackBits data.
 */
export function encodeRasterLines(bmp: Bitmap, media: BrotherMedia): Uint8Array {
  const parts: number[] = [];
  for (let y = 0; y < bmp.height; y++) {
    const row = bmp.data.subarray(y * bmp.width, (y + 1) * bmp.width);
    let any = false;
    for (let x = 0; x < row.length; x++) if (row[x]) { any = true; break; }
    if (!any) {
      parts.push(0x5a);
      continue;
    }
    const packed = packBits(packHeadRow(row, media));
    parts.push(0x67, 0x00, packed.length);
    for (const b of packed) parts.push(b);
  }
  return Uint8Array.from(parts);
}

export type RasterCheck = { ok: true; lines: number } | { ok: false; error: string };

/**
 * Server-side guard: a page's raster must be ONLY well-formed "Z" / "g 00 n"
 * lines that each expand to exactly 162 bytes, so nothing but pixels can
 * reach the printer from the browser.
 */
export function checkRasterLines(data: Uint8Array): RasterCheck {
  let i = 0;
  let lines = 0;
  while (i < data.length) {
    const c = data[i];
    if (c === 0x5a) {
      i++;
      lines++;
      continue;
    }
    if (c !== 0x67 || i + 2 >= data.length || data[i + 1] !== 0x00) return { ok: false, error: `Bad raster command at byte ${i}.` };
    const n = data[i + 2];
    if (n === 0 || i + 3 + n > data.length) return { ok: false, error: `Truncated raster line at byte ${i}.` };
    const row = unpackBits(data.subarray(i + 3, i + 3 + n));
    if (!row || row.length !== ROW_BYTES) return { ok: false, error: `Raster line at byte ${i} doesn't expand to ${ROW_BYTES} bytes.` };
    i += 3 + n;
    lines++;
  }
  return { ok: true, lines };
}

// ── Job options ───────────────────────────────────────────────────────────

export type CutMode = "each" | "every" | "end" | "none";
export const CUT_MODE_LABEL: Record<CutMode, string> = {
  each: "Cut after every label",
  every: "Cut every few labels",
  end: "One strip, cut at the end",
  none: "Don't cut (tear off)",
};

export type DirectPrintOptions = {
  cut: CutMode;
  /** "every": cut after this many labels (Brother ESC i A, 1–255). */
  cutEvery: number;
  /** Brother ESC i z flag 0x40: priority to print quality (slower, crisper). */
  quality: boolean;
  /** Brother ESC i K bit 7: 600 dpi along the label (sharper QR edges). */
  hiRes: boolean;
};

export const DEFAULT_DIRECT_OPTIONS: DirectPrintOptions = { cut: "each", cutEvery: 5, quality: true, hiRes: false };

const CUT_MODES: CutMode[] = ["each", "every", "end", "none"];

export function sanitizeDirectOptions(raw: unknown): DirectPrintOptions {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const n = Math.round(Number(r.cutEvery));
  return {
    cut: typeof r.cut === "string" && (CUT_MODES as string[]).includes(r.cut) ? (r.cut as CutMode) : DEFAULT_DIRECT_OPTIONS.cut,
    cutEvery: Number.isFinite(n) ? Math.min(MAX_CUT_EVERY, Math.max(1, n)) : DEFAULT_DIRECT_OPTIONS.cutEvery,
    quality: typeof r.quality === "boolean" ? r.quality : DEFAULT_DIRECT_OPTIONS.quality,
    hiRes: typeof r.hiRes === "boolean" ? r.hiRes : DEFAULT_DIRECT_OPTIONS.hiRes,
  };
}

/** Everything the printer is told, in words, for the confirm line in the UI. */
export function describeJob(media: BrotherMedia, feedIn: number, o: DirectPrintOptions, labels: number): string {
  const size = media.form === "continuous"
    ? `${media.widthMm === 104 ? 103.6 : media.widthMm} mm continuous tape, ${Math.round(feedIn * 100) / 100}″ long`
    : `${media.widthMm} × ${media.lengthMm} mm die-cut labels`;
  const cut = o.cut === "every" ? `cut every ${o.cutEvery} labels` : CUT_MODE_LABEL[o.cut].toLowerCase();
  const q = [o.quality ? "quality priority" : "speed priority", o.hiRes ? "600 dpi lengthwise" : null].filter(Boolean).join(", ");
  return `${labels} label${labels === 1 ? "" : "s"} · ${size} · ${cut} · ${q}`;
}

// ── Job assembly ──────────────────────────────────────────────────────────

export type JobPage = { raster: Uint8Array; lines: number; copies: number };

/**
 * Inline control bytes (Uint8Array) interleaved with indexes into the unique
 * page rasters, so 200 copies of one label upload and download that label
 * once. The Pi writes the parts in order to TCP 9100 and knows nothing about
 * the protocol. flattenJob() gives the exact bytes (tests).
 */
export type JobParts = { parts: Array<Uint8Array | number>; blobs: Uint8Array[]; labels: number };

function le32(n: number): number[] {
  return [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff];
}

export function pageHeader(media: BrotherMedia, lines: number, o: DirectPrintOptions, first: boolean): Uint8Array {
  const autoCut = o.cut === "each" || o.cut === "every";
  const cutAtEnd = o.cut !== "none";
  const every = o.cut === "every" ? o.cutEvery : 1;
  // brother_ql: 0x80 recovery | type | width | length (+ quality 0x40).
  const flags = 0x80 | 0x02 | 0x04 | 0x08 | (o.quality ? 0x40 : 0);
  const feed = media.form === "continuous" ? CONTINUOUS_FEED_DOTS : 0;
  return Uint8Array.from([
    0x1b, 0x69, 0x7a, flags, media.form === "continuous" ? 0x0a : 0x0b, media.widthMm, media.lengthMm, ...le32(lines), first ? 0 : 1, 0,
    0x1b, 0x69, 0x4d, autoCut ? 0x40 : 0x00,
    ...(autoCut ? [0x1b, 0x69, 0x41, every] : []),
    0x1b, 0x69, 0x4b, (cutAtEnd ? 0x08 : 0) | (o.hiRes ? 0x40 : 0),
    0x1b, 0x69, 0x64, feed & 0xff, (feed >> 8) & 0xff,
    0x4d, 0x02,
  ]);
}

export function jobPreamble(): Uint8Array {
  const out = new Uint8Array(INVALIDATE_BYTES + 2 + 4 + 4);
  out.set([0x1b, 0x40, 0x1b, 0x69, 0x61, 0x01, 0x1b, 0x69, 0x21, 0x00], INVALIDATE_BYTES);
  return out;
}

export type BuildResult = { ok: true; job: JobParts } | { ok: false; error: string };

export function buildJob(media: BrotherMedia, pages: JobPage[], o: DirectPrintOptions): BuildResult {
  const blobs: Uint8Array[] = [];
  const parts: Array<Uint8Array | number> = [jobPreamble()];
  const total = pages.reduce((n, p) => n + Math.max(0, Math.floor(p.copies)), 0);
  if (total < 1) return { ok: false, error: "Nothing to print." };
  if (total > MAX_COPIES * 2) return { ok: false, error: `At most ${MAX_COPIES * 2} labels in one direct job.` };
  let bytes = 0;
  let printed = 0;
  for (const p of pages) {
    const copies = Math.max(0, Math.floor(p.copies));
    if (copies === 0) continue;
    const chk = checkRasterLines(p.raster);
    if (!chk.ok) return { ok: false, error: chk.error };
    if (chk.lines !== p.lines || chk.lines < 1) return { ok: false, error: "Raster line count doesn't match the page." };
    bytes += p.raster.length;
    if (bytes > MAX_JOB_RASTER_BYTES) return { ok: false, error: "This job is too big to send at once." };
    const idx = blobs.push(p.raster) - 1;
    for (let c = 0; c < copies; c++) {
      parts.push(pageHeader(media, p.lines, o, printed === 0), idx);
      printed++;
      parts.push(Uint8Array.of(printed === total ? 0x1a : 0x0c));
    }
  }
  return { ok: true, job: { parts, blobs, labels: total } };
}

export function flattenJob(job: JobParts): Uint8Array {
  const chunks = job.parts.map((p) => (typeof p === "number" ? job.blobs[p] : p));
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

// ── base64 (browser + Node both have atob/btoa) ───────────────────────────

export function toBase64(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromBase64(s: string): Uint8Array | null {
  try {
    const bin = atob(s);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

/** The wire form the Pi reads: strings are base64 control bytes, numbers index `blobs`. */
export function jobToWire(job: JobParts): { parts: Array<string | number>; blobs: string[]; labels: number } {
  return { parts: job.parts.map((p) => (typeof p === "number" ? p : toBase64(p))), blobs: job.blobs.map(toBase64), labels: job.labels };
}

// ── Printer status (ESC i S reply, 32 bytes) ──────────────────────────────

export type PrinterStatus = {
  ok: boolean;
  model: string;
  mediaWidthMm: number;
  mediaLengthMm: number;
  mediaType: "continuous" | "die-cut" | "none";
  errors: string[];
  statusType: string;
};

const ERR1: Array<[number, string]> = [[0x01, "No labels loaded"], [0x04, "Cutter jam"], [0x20, "Printer turned off"]];
const ERR2: Array<[number, string]> = [
  [0x01, "Wrong roll loaded for this job"],
  [0x02, "Printer memory full"],
  [0x04, "Communication error"],
  [0x10, "Roll cover is open"],
  [0x40, "Labels can't feed (roll ended or jammed)"],
  [0x80, "Printer system error"],
];
const STATUS_TYPE: Record<number, string> = { 0x00: "status reply", 0x01: "printing completed", 0x02: "error", 0x04: "turned off", 0x05: "notification", 0x06: "phase change" };

export function decodeStatus(b: Uint8Array | null): PrinterStatus | null {
  if (!b || b.length < 32 || b[0] !== 0x80 || b[1] !== 0x20) return null;
  const errors: string[] = [];
  for (const [m, t] of ERR1) if (b[8] & m) errors.push(t);
  for (const [m, t] of ERR2) if (b[9] & m) errors.push(t);
  const model = b[4] === 0x43 ? "QL-1100" : b[4] === 0x44 ? "QL-1110NWB" : b[4] === 0x45 ? "QL-1115NWB" : `model 0x${b[4].toString(16)}`;
  return {
    ok: errors.length === 0 && b[18] !== 0x02,
    model,
    mediaWidthMm: b[10],
    mediaLengthMm: b[17],
    mediaType: b[11] === 0x0a ? "continuous" : b[11] === 0x0b ? "die-cut" : "none",
    errors,
    statusType: STATUS_TYPE[b[18]] ?? `type 0x${b[18].toString(16)}`,
  };
}

/** Plain-English one-liner of what's loaded (Equipment / Label Studio badge). */
export function statusText(s: PrinterStatus): string {
  const loaded = s.mediaType === "none"
    ? "no labels loaded"
    : s.mediaType === "continuous"
      ? `${s.mediaWidthMm} mm continuous tape loaded`
      : `${s.mediaWidthMm} × ${s.mediaLengthMm} mm die-cut labels loaded`;
  return s.errors.length ? `${s.errors.join("; ")} (${loaded})` : `Ready, ${loaded}`;
}

/** Does the loaded roll match the job? (null when the Pi couldn't read status.) */
export function loadedMatches(s: PrinterStatus | null, media: BrotherMedia): boolean | null {
  if (!s || s.mediaType === "none") return s ? false : null;
  if (s.mediaType !== media.form) return false;
  if (s.mediaWidthMm !== media.widthMm) return false;
  return media.form === "continuous" || Math.abs(s.mediaLengthMm - media.lengthMm) <= 1;
}

// ── Self-tests ────────────────────────────────────────────────────────────

export function __runBrotherRasterTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (cond: boolean, msg: string) => {
    if (cond) passed++;
    else {
      failed++;
      console.error("FAIL brother-raster-core:", msg);
    }
  };

  // Pin maths: every media fits the 1296-pin head with nothing left over negative.
  for (const m of BROTHER_MEDIA) {
    const left = HEAD_PINS - m.printDots - m.rightPins;
    ok(left >= 0, `${m.key} fits the head`);
    ok(m.printDots < m.fullWidthDots, `${m.key} print < full width`);
    if (m.form === "die-cut") ok(m.printLengthDots < m.fullLengthDots, `${m.key} print < full length`);
  }
  ok(HEAD_PINS / 8 === ROW_BYTES, "1296 pins = 162 bytes");
  ok(mediaByKey("c62")?.printDots === 696 && mediaByKey("c62")?.rightPins === 56, "62 mm: 696 dots, right 56 (brother_ql)");
  ok(mediaByKey("c29")?.rightPins === 50 && HEAD_PINS - 306 - 50 === 940, "29 mm: Brother left 940");
  ok(mediaByKey("d102x152")?.printLengthDots === 1660, "4x6 prints 1660 lines");

  // Stock → media.
  const base = { vendor: "brother", form: "continuous", partNumber: "DK-2205", name: "", shape: "rect", edgeIn: 0.06, endIn: 0.12, sourceUrl: "" } as const;
  const stock = (acrossIn: number, feedIn: number, extra: Partial<LabelStock> = {}): LabelStock => ({ ...base, id: "t", acrossIn, feedIn, ...extra }) as LabelStock;
  const m62 = mediaForStock(stock(62 / 25.4, 2.5));
  ok(m62.ok && m62.media.key === "c62", "DK-2205 → c62");
  const m4 = mediaForStock(stock(101.6 / 25.4, 2));
  ok(m4.ok && m4.media.key === "c102", "4in tape → c102");
  const m407 = mediaForStock(stock(103.6 / 25.4, 2));
  ok(m407.ok && m407.media.widthMm === 104, "4.07in tape reports 104");
  const d = mediaForStock(stock(62 / 25.4, 29 / 25.4, { form: "die-cut" }));
  ok(d.ok && d.media.key === "d62x29", "DK-1209 → d62x29");
  const d60 = mediaForStock(stock(60 / 25.4, 86 / 25.4, { form: "die-cut" }));
  ok(d60.ok && d60.media.lengthMm === 87, "60x86 reports 87 (Brother status table)");
  const r24 = mediaForStock(stock(24 / 25.4, 24 / 25.4, { form: "die-cut", shape: "circle" }));
  ok(r24.ok && r24.media.round, "24 mm round");
  ok(!mediaForStock(stock(2, 1, { vendor: "custom" })).ok, "custom refused");
  ok(!mediaForStock(stock(70 / 25.4, 2)).ok, "70 mm tape refused");

  // Geometry.
  const c62 = mediaByKey("c62")!;
  const g = rasterGeometry(c62, 2.5);
  ok(g.widthDots === 696 && g.lines === 750 - 70 && g.offsetYDots === 35 && g.offsetXDots === 18, "62 mm × 2.5in: 696 × 680, offsets 18/35");
  const gh = rasterGeometry(c62, 2.5, true);
  ok(gh.lines === 1360 && gh.yScale === 2, "600 dpi doubles lines");
  const gs = rasterGeometry(c62, 1);
  ok(gs.lines === 231 && gs.padLines === 1, "1in piece padded to Brother's 301-dot minimum");
  const gd = rasterGeometry(mediaByKey("d62x29")!, 99);
  ok(gd.lines === 271 && gd.offsetYDots === 35, "die-cut length is fixed");

  // Row packing: label's left edge → highest pin of the print area.
  const row = new Uint8Array(696);
  row[0] = 1;
  const head = packHeadRow(row, c62);
  const pin = 56 + 696 - 1;
  ok(head[pin >> 3] === (0x80 >> (pin & 7)), "left dot mirrored to pin 751");
  const row2 = new Uint8Array(696);
  row2[695] = 1;
  ok(packHeadRow(row2, c62)[56 >> 3] === (0x80 >> (56 & 7)), "right dot on pin 56");

  // PackBits: Brother's worked example and round trips.
  const ex = Uint8Array.from([...new Array(20).fill(0), 0x22, 0x22, 0x23, 0xba, 0xbf, 0xa2, 0x22, 0x2b]);
  const pk = packBits(ex);
  ok(pk[0] === 0xed && pk[1] === 0x00 && pk[2] === 0xff && pk[3] === 0x22 && pk[4] === 0x05, "Brother M 02 example (ED 00 FF 22 05 …)");
  for (const sample of [ex, new Uint8Array(162), Uint8Array.from({ length: 162 }, (_, i) => (i * 37) & 0xff), Uint8Array.from({ length: 300 }, (_, i) => (i % 7 ? 0xff : 0))]) {
    const back = unpackBits(packBits(sample));
    ok(!!back && back.length === sample.length && back.every((v, i) => v === sample[i]), `packbits round trip (${sample.length})`);
  }
  ok(packBits(new Uint8Array(162)).length === 4, "blank row: 2 runs (128 + 34)");

  // Encode + check.
  const bmp: Bitmap = { width: 696, height: 4, data: new Uint8Array(696 * 4) };
  bmp.data.fill(1, 696, 696 + 100);
  const enc = encodeRasterLines(bmp, c62);
  ok(enc[0] === 0x5a && enc[1] === 0x67 && enc[2] === 0x00, "Z for blank, g 00 n for ink");
  const chk = checkRasterLines(enc);
  ok(chk.ok && chk.lines === 4, "4 lines check out");
  ok(!checkRasterLines(Uint8Array.from([0x1b, 0x40])).ok, "control codes refused in raster");
  ok(!checkRasterLines(Uint8Array.from([0x67, 0x00, 0x02, 0x00, 0x01])).ok, "short line refused");

  // Options.
  const so = sanitizeDirectOptions({ cut: "every", cutEvery: 999, quality: false, hiRes: true });
  ok(so.cut === "every" && so.cutEvery === 255 && !so.quality && so.hiRes, "options clamp");
  ok(sanitizeDirectOptions({ cut: "zap" }).cut === "each", "bad cut → default");

  // Page header bytes.
  const h = pageHeader(c62, 680, DEFAULT_DIRECT_OPTIONS, true);
  ok(h[0] === 0x1b && h[1] === 0x69 && h[2] === 0x7a && h[3] === 0xce && h[4] === 0x0a && h[5] === 62 && h[6] === 0, "ESC i z continuous 62, flags CE");
  ok(h[7] === (680 & 0xff) && h[8] === 680 >> 8 && h[11] === 0, "raster count LE, first page 0");
  const hex = Array.from(h).map((b) => b.toString(16).padStart(2, "0")).join(" ");
  ok(hex.includes("1b 69 4d 40") && hex.includes("1b 69 41 01") && hex.includes("1b 69 4b 08") && hex.includes("1b 69 64 23 00") && hex.endsWith("4d 02"), "auto cut, every 1, cut at end, 35-dot feed, TIFF");
  const hd = Array.from(pageHeader(mediaByKey("d62x29")!, 271, { cut: "none", cutEvery: 1, quality: false, hiRes: true }, false)).map((b) => b.toString(16).padStart(2, "0")).join(" ");
  ok(hd.startsWith("1b 69 7a 8e 0b 3e 1d") && hd.includes("1b 69 4d 00") && !hd.includes("1b 69 41") && hd.includes("1b 69 4b 40") && hd.includes("1b 69 64 00 00"), "die-cut: no cut, 600 dpi, margin 0");

  // Job: 3 copies of one label, then 1 of another.
  const page = { raster: enc, lines: 4, copies: 3 };
  const page2 = { raster: encodeRasterLines({ width: 696, height: 4, data: new Uint8Array(696 * 4) }, c62), lines: 4, copies: 1 };
  const built = buildJob(c62, [page, page2], DEFAULT_DIRECT_OPTIONS);
  ok(built.ok && built.job.blobs.length === 2 && built.job.labels === 4, "unique rasters stored once");
  if (built.ok) {
    const flat = flattenJob(built.job);
    ok(flat.slice(0, INVALIDATE_BYTES).every((b) => b === 0) && flat[INVALIDATE_BYTES] === 0x1b && flat[INVALIDATE_BYTES + 1] === 0x40, "invalidate then ESC @");
    ok(flat[flat.length - 1] === 0x1a, "last page ends with Control-Z");
    ok(flat.filter((b, i) => b === 0x0c && flat[i - 1] !== 0x00).length >= 1, "middle pages end with FF");
    const wire = jobToWire(built.job);
    ok(wire.parts.filter((p) => typeof p === "number").length === 4, "4 page refs on the wire");
    const back = fromBase64(wire.blobs[0]);
    ok(!!back && back.length === enc.length, "base64 round trip");
  }
  ok(!buildJob(c62, [{ raster: enc, lines: 5, copies: 1 }], DEFAULT_DIRECT_OPTIONS).ok, "line count mismatch refused");
  ok(!buildJob(c62, [{ raster: enc, lines: 4, copies: 0 }], DEFAULT_DIRECT_OPTIONS).ok, "zero labels refused");
  ok(describeJob(c62, 2.5, DEFAULT_DIRECT_OPTIONS, 3).includes("62 mm continuous tape, 2.5″ long"), "describe");

  // Test pattern.
  const tg = rasterGeometry(c62, 2);
  const tp = testPatternBitmap(tg);
  ok(tp.width === 696 && tp.height === tg.lines && tp.data[0] === 1 && tp.data[tp.data.length - 1] === 1, "test pattern border corners");
  const tpc = checkRasterLines(encodeRasterLines(tp, c62));
  ok(tpc.ok && tpc.lines === tg.lines, "test pattern encodes");

  // Status decode.
  const st = new Uint8Array(32);
  st.set([0x80, 0x20, 0x42, 0x34, 0x44, 0x30]);
  st[10] = 62;
  st[11] = 0x0a;
  const ds = decodeStatus(st);
  ok(!!ds && ds.ok && ds.model === "QL-1110NWB" && ds.mediaWidthMm === 62, "status: 1110NWB ready, 62 mm");
  ok(!!ds && loadedMatches(ds, c62) === true && loadedMatches(ds, mediaByKey("c29")!) === false, "loaded roll match");
  ok(!!ds && statusText(ds) === "Ready, 62 mm continuous tape loaded", "status text");
  st[9] = 0x10;
  const de = decodeStatus(st);
  ok(!!de && !de.ok && de.errors.includes("Roll cover is open"), "cover open");
  ok(decodeStatus(new Uint8Array(10)) === null && loadedMatches(null, c62) === null, "no status");

  return { passed, failed };
}
