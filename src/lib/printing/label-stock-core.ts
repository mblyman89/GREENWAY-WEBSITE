/**
 * label-stock-core.ts — the Label Studio's catalogue of label STOCK (the
 * physical DK roll a label is printed on) and of the PRINTERS it can go
 * through, plus the fit checks that stop an employee from designing a label
 * the store's printer cannot physically feed.
 *
 * D288 (owner): "I need your help changing the label maker from the rollo to
 * this new one, Brother QL-1110NWBC … I will use it mostly with the 2.4”x100’
 * continuous rolls, but I may in the future want other sizes, so let’s include
 * all the various sizes please … I want the option to use continuous rolls as
 * well as precut ones … Remove all rollo logic and methods, it has been
 * decommissioned." The Rollo X1040 profile and its Rollo / OnlineLabels /
 * Zebra / DYMO stock are gone; every Brother DK roll the QL-1110NWB(C) takes
 * is listed instead, both die-cut (precut) and continuous (any length).
 *
 * Pure + deterministic: no React, no DB, no fetch. Every catalogue entry
 * carries the URL it was verified against (standing rule 2 — never guess).
 * Research notes: docs/brother-label-printing.md.
 *
 * ORIENTATION CONVENTION: `acrossIn` is the dimension ACROSS the roll (the
 * width of the DK roll, along the print head); `feedIn` is the dimension
 * along the feed. Brother's Raster Command Reference lists every size as
 * width (across) × length (feed), e.g. 62 mm × 29 mm (DK-1209) is 62 mm across.
 *
 * PRINTABLE AREA: the QL-1110NWB cannot print the outer edge of a label. The
 * Raster Command Reference gives a width offset (1.5 mm on most rolls) on each
 * side and, for die-cut labels, a length offset (3 mm on most) at each end;
 * continuous tape has a minimum 3 mm feed margin. Each stock carries those as
 * `edgeIn` / `endIn` and the layout never places ink inside them.
 */

// ── Types ───────────────────────────────────────────────────────────────────

export type StockVendor = "brother" | "custom";
export type LabelShape = "rect" | "circle";
/** Die-cut = precut labels with a gap; continuous = a strip cut to any length. */
export type StockForm = "die-cut" | "continuous";

export type LabelStock = {
  /** Stable id stored in templates and print history (never reuse). */
  id: string;
  vendor: StockVendor;
  form: StockForm;
  /** The vendor's own part / SKU number, exactly as listed. */
  partNumber: string;
  /** Short human name, e.g. "Continuous paper tape". */
  name: string;
  acrossIn: number;
  feedIn: number;
  shape: LabelShape;
  /** Unprintable strip on each side, across the roll (Brother "width offset"). */
  edgeIn: number;
  /** Unprintable strip at each end, along the feed (Brother "length offset" / feed margin). */
  endIn: number;
  /** Labels side by side on the liner. Default 1. */
  across?: number;
  labelsPerRoll?: number;
  /** Continuous rolls: length of the roll in feet. */
  rollFeet?: number;
  /** Paper, film, removable… (shown in the picker). */
  material?: string;
  /** Where the size was verified. */
  sourceUrl: string;
  /** Anything staff should know when they buy or load it. */
  note?: string;
  /** Set when the printer can load it but staff should know a limitation. */
  caution?: string;
};

export type PrinterProfile = {
  id: string;
  name: string;
  dpi: number;
  /** Across-the-roll width the printer accepts, inclusive. null = unknown. */
  minAcrossIn: number | null;
  maxAcrossIn: number | null;
  media: "direct-thermal" | "any";
  /** True when the printer needs die-cut labels with a gap or perforation. */
  needsGapOrPerf: boolean;
  /** Vendors whose stock the maker itself recommends. */
  nativeVendors: StockVendor[];
  sourceUrls: string[];
  note?: string;
};

export type FitSeverity = "ok" | "warn" | "block";
export type FitMessage = { severity: FitSeverity; code: string; text: string };
export type FitResult = { severity: FitSeverity; messages: FitMessage[] };

// ── Sources (verified 2026; see docs/brother-label-printing.md) ─────────────

export const SRC = {
  brotherProduct: "https://www.brother-usa.com/p/thermal-printers-labelers/QL1110NWB",
  rasterReference: "https://download.brother.com/welcome/docp100366/cv_ql1100_eng_raster_100.pdf",
  userGuide: "https://download.brother.com/welcome/docp100364/ql-1110nwb_use_ug_03.pdf",
  dkFinder: "https://www.ptouchdirect.com/ptouch/brother-dk-label-finder.html",
  dkChart: "https://docs.rs-online.com/8edb/0900766b8168e05e.pdf",
} as const;

// ── Printers ────────────────────────────────────────────────────────────────

/**
 * The store's printer (equipment asset PRN-LABEL-01). brother-usa.com: 300 dpi
 * direct thermal, labels up to 4.09″ wide (4″ print width), die-cut and
 * continuous DK rolls, Wi-Fi / Ethernet / Bluetooth / USB, Mac + Windows.
 * Narrowest DK roll is 12 mm (0.47″).
 */
export const BROTHER_QL1110NWB: PrinterProfile = {
  id: "brother-ql1110nwb",
  name: "Brother QL-1110NWBC",
  dpi: 300,
  minAcrossIn: 0.47,
  maxAcrossIn: 4.09,
  media: "direct-thermal",
  needsGapOrPerf: false,
  nativeVendors: ["brother"],
  sourceUrls: [SRC.brotherProduct, SRC.rasterReference],
  note:
    "Direct thermal (no ink, no ribbon). Use genuine Brother DK rolls — Brother warns other labels can damage the printer. " +
    "The roll's own size must match the paper size you print to; for continuous rolls the length is whatever you choose.",
};

/** Escape hatch for any other printer: no width check, staff picks the dpi. */
export function genericPrinter(dpi: 203 | 300 | 600 = 300): PrinterProfile {
  return {
    id: `generic-${dpi}`,
    name: `Other printer (${dpi} dpi)`,
    dpi,
    minAcrossIn: null,
    maxAcrossIn: null,
    media: "any",
    needsGapOrPerf: false,
    nativeVendors: [],
    sourceUrls: [],
    note: "No width limits are known for this printer — check its manual before buying stock.",
  };
}

export const PRINTERS: PrinterProfile[] = [BROTHER_QL1110NWB, genericPrinter(300), genericPrinter(203)];

/** Unknown / retired ids (e.g. the decommissioned "rollo-x1040") → the Brother. */
export function printerById(id: string | null | undefined): PrinterProfile {
  return PRINTERS.find((p) => p.id === id) ?? BROTHER_QL1110NWB;
}

// ── Stock catalogue ─────────────────────────────────────────────────────────

/** mm → inches, rounded to 1/1000″ so ids and page sizes stay readable. */
export function mmToIn(mm: number): number {
  return Math.round((mm / 25.4) * 1000) / 1000;
}

/** Continuous tape: shortest / longest label the studio will cut (raster ref: 25.4 mm min). */
export const CONTINUOUS_MIN_IN = 1;
export const CONTINUOUS_MAX_IN = 12;

const STD_EDGE_MM = 1.5;
const STD_END_MM = 3;

const die = (
  part: string,
  wMm: number,
  lMm: number,
  name: string,
  extra: Partial<LabelStock> & { edgeMm?: number; endMm?: number } = {},
): LabelStock => {
  const { edgeMm = STD_EDGE_MM, endMm = STD_END_MM, ...rest } = extra;
  return {
    id: `dk-${part.replace(/^DK-/i, "").toLowerCase()}`,
    vendor: "brother",
    form: "die-cut",
    partNumber: part,
    name,
    acrossIn: mmToIn(wMm),
    feedIn: mmToIn(lMm),
    shape: "rect",
    edgeIn: mmToIn(edgeMm),
    endIn: mmToIn(endMm),
    material: "Paper",
    sourceUrl: SRC.dkFinder,
    ...rest,
  };
};

/** A Brother driver die-cut size whose DK roll number we could not verify. */
const dieSize = (wMm: number, lMm: number, name: string): LabelStock => ({
  ...die(`${wMm}mm x ${lMm}mm`, wMm, lMm, name, { sourceUrl: SRC.rasterReference }),
  id: `dk-die-${wMm}x${lMm}`,
  note: "A die-cut size the QL-1110NWB driver supports (Brother raster reference). Check the DK number on the roll box.",
});

const round = (part: string, dMm: number, name: string, marginMm: number, extra: Partial<LabelStock> = {}): LabelStock => ({
  ...die(part, dMm, dMm, name, { edgeMm: marginMm, endMm: marginMm }),
  shape: "circle",
  ...extra,
});

/** Default length of a continuous label before staff change it (QR + a line of text). */
export const CONTINUOUS_DEFAULT_IN = 1.5;

const cont = (part: string, wMm: number, name: string, extra: Partial<LabelStock> & { edgeMm?: number } = {}): LabelStock => {
  const { edgeMm = STD_EDGE_MM, ...rest } = extra;
  return {
    id: `dk-${part.replace(/^DK-/i, "").toLowerCase()}`,
    vendor: "brother",
    form: "continuous",
    partNumber: part,
    name,
    acrossIn: mmToIn(wMm),
    feedIn: CONTINUOUS_DEFAULT_IN,
    shape: "rect",
    edgeIn: mmToIn(edgeMm),
    endIn: mmToIn(STD_END_MM),
    rollFeet: 100,
    material: "Paper",
    sourceUrl: SRC.dkFinder,
    ...rest,
  };
};

export const LABEL_STOCK: LabelStock[] = [
  // Continuous rolls — cut to any length (the owner's everyday roll is DK-2205).
  cont("DK-2205", 62, "Continuous paper tape 2.4″ (everyday roll)", { note: "The everyday roll: 2.4″ (62 mm) × 100′ white paper. Pick any length." }),
  cont("DK-2214", 12, "Continuous paper tape 0.47″"),
  cont("DK-2210", 29, "Continuous paper tape 1.1″"),
  cont("DK-2225", 38, "Continuous paper tape 1.5″"),
  cont("DK-2223", 50, "Continuous paper tape 2″"),
  cont("DK-N5224", 54, "Continuous non-adhesive paper 2.1″", { edgeMm: 1.9, material: "Paper, non-adhesive", sourceUrl: SRC.dkChart, note: "No adhesive — for tags and inserts, not stickers." }),
  cont("DK-2243", 101.6, "Continuous wide paper tape 4″", { note: "4″ wide rolls fit the QL-1100 series (this printer)." }),
  cont("DK-2246", 103.6, "Continuous wide paper tape 4.07″", { edgeMm: 1, note: "4.07″ wide rolls fit the QL-1100 series (this printer)." }),
  cont("DK-2212", 62, "Continuous white film tape 2.4″", { rollFeet: 50, material: "Film (water resistant)" }),
  cont("DK-2113", 62, "Continuous clear film tape 2.4″", { rollFeet: 50, material: "Clear film", note: "Clear tape: scanners read it best on a light-coloured surface." }),
  cont("DK-2606", 62, "Continuous yellow film tape 2.4″", { rollFeet: 50, material: "Yellow film" }),
  cont("DK-4205", 62, "Continuous removable paper tape 2.4″", { material: "Paper, removable adhesive", sourceUrl: SRC.dkChart }),
  cont("DK-4605", 62, "Continuous removable yellow paper 2.4″", { material: "Yellow paper, removable adhesive", sourceUrl: SRC.dkChart }),
  cont("DK-2211", 29, "Continuous white film tape 1.1″", { rollFeet: 50, material: "Film (water resistant)" }),
  cont("DK-2251", 62, "Continuous black/red paper tape 2.4″", {
    rollFeet: 50,
    material: "Black/red paper",
    sourceUrl: SRC.dkChart,
    caution: "DK-2251 is the two-colour roll made for the QL-800 series. The QL-1110NWB prints black only — use DK-2205 instead.",
  }),

  // Die-cut (precut) labels — one fixed size per roll.
  die("DK-1209", 62, 29, "Small address label (2.4″ × 1.1″)", { labelsPerRoll: 800 }),
  die("DK-1201", 29, 90, "Standard address label", { labelsPerRoll: 400 }),
  die("DK-1208", 38, 90, "Large address label", { labelsPerRoll: 400 }),
  die("DK-1204", 17, 54, "Multi-purpose label", { labelsPerRoll: 400 }),
  die("DK-1203", 17, 87, "File folder label", { labelsPerRoll: 300 }),
  die("DK-1221", 23, 23, "Square label (0.9″)", { labelsPerRoll: 1000 }),
  die("DK-1202", 62, 100, "Shipping / name badge label", { labelsPerRoll: 300 }),
  die("DK-1234", 60, 86, "Name badge label", { labelsPerRoll: 260 }),
  die("DK-1240", 101.6, 50.8, "Large multi-purpose label (4″ × 2″)", { labelsPerRoll: 600, endMm: 3.05 }),
  die("DK-1241", 101.6, 152.4, "Large shipping label (4″ × 6″)", { labelsPerRoll: 200, endMm: 6.1 }),
  die("DK-1247", 103.6, 164, "Large shipping label (4.07″ × 6.4″)", { labelsPerRoll: 180, edgeMm: 1, endMm: 5 }),
  round("DK-1219", 12, "Small round label (0.47″)", 2, { labelsPerRoll: 1200 }),
  round("DK-1218", 24, "Large round label (0.94″)", 2, { labelsPerRoll: 1000 }),
  round("DK-1207", 58, "CD/DVD round film label (2.2″)", 3, { labelsPerRoll: 100, material: "Film" }),
  dieSize(29, 42, "Die-cut 1.1″ × 1.6″"),
  dieSize(39, 48, "Die-cut 1.5″ × 1.9″"),
  dieSize(52, 29, "Die-cut 2″ × 1.1″"),
];

export const VENDOR_LABEL: Record<StockVendor, string> = {
  brother: "Brother",
  custom: "Custom size",
};

export const FORM_LABEL: Record<StockForm, string> = {
  "die-cut": "Die-cut (precut)",
  continuous: "Continuous roll",
};

/** "dk-2205-l2.5" → { base: "dk-2205", lengthIn: 2.5 }. */
const CONT_ID_RE = /^(dk-[a-z0-9]+)-l(\d+(?:\.\d+)?)$/;

/** A continuous roll cut to `lengthIn` (clamped to 1″–12″, 1/100″ steps). */
export function continuousStock(base: LabelStock, lengthIn: number): LabelStock {
  if (base.form !== "continuous") return base;
  const root = LABEL_STOCK.find((s) => s.id === base.id.replace(CONT_ID_RE, "$1")) ?? base;
  const n = Number.isFinite(lengthIn) ? lengthIn : CONTINUOUS_DEFAULT_IN;
  const len = Math.round(Math.min(CONTINUOUS_MAX_IN, Math.max(CONTINUOUS_MIN_IN, n)) * 100) / 100;
  if (len === root.feedIn) return root;
  return { ...root, id: `${root.id}-l${len}`, feedIn: len };
}

export function stockById(id: string | null | undefined): LabelStock | null {
  if (!id) return null;
  const hit = LABEL_STOCK.find((s) => s.id === id);
  if (hit) return hit;
  const m = CONT_ID_RE.exec(id);
  if (m) {
    const base = LABEL_STOCK.find((s) => s.id === m[1] && s.form === "continuous");
    const len = Number(m[2]);
    if (!base || len < CONTINUOUS_MIN_IN || len > CONTINUOUS_MAX_IN) return null;
    return continuousStock(base, len);
  }
  return parseCustomStockId(id);
}

/** Every continuous roll width the printer takes, in inches (for custom-size checks). */
export function rollWidthsIn(): number[] {
  return [...new Set(LABEL_STOCK.filter((s) => s.form === "continuous").map((s) => s.acrossIn))].sort((a, b) => a - b);
}

// ── Custom sizes ────────────────────────────────────────────────────────────

/** Bounds for a typed-in size (narrowest DK roll is 12 mm; longest cut 12″). */
export const CUSTOM_MIN_IN = 0.47;
export const CUSTOM_MAX_IN = 12;

/** "custom-2.25x1.25" or "custom-2x2-circle" → a stock, else null. */
export function parseCustomStockId(id: string): LabelStock | null {
  const m = /^custom-(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)(-circle)?$/.exec(id);
  if (!m) return null;
  const r = customStock(Number(m[1]), Number(m[2]), m[3] ? "circle" : "rect");
  return r.ok ? r.stock : null;
}

export function customStock(
  acrossIn: number,
  feedIn: number,
  shape: LabelShape = "rect",
): { ok: true; stock: LabelStock } | { ok: false; error: string } {
  if (!Number.isFinite(acrossIn) || !Number.isFinite(feedIn)) return { ok: false, error: "Enter the width and height in inches." };
  if (acrossIn < CUSTOM_MIN_IN || feedIn < CUSTOM_MIN_IN) return { ok: false, error: `Labels must be at least ${CUSTOM_MIN_IN}″ each way.` };
  if (acrossIn > CUSTOM_MAX_IN || feedIn > CUSTOM_MAX_IN) return { ok: false, error: `Labels can be at most ${CUSTOM_MAX_IN}″ each way.` };
  // Round to 1/1000″ so ids are stable and readable.
  const a = Math.round(acrossIn * 1000) / 1000;
  const f = shape === "circle" ? a : Math.round(feedIn * 1000) / 1000;
  return {
    ok: true,
    stock: {
      id: `custom-${a}x${f}${shape === "circle" ? "-circle" : ""}`,
      vendor: "custom",
      form: "die-cut",
      partNumber: "—",
      name: shape === "circle" ? `${fmtIn(a)} circle` : `${fmtIn(a)} × ${fmtIn(f)}`,
      acrossIn: a,
      feedIn: f,
      shape,
      edgeIn: mmToIn(STD_EDGE_MM),
      endIn: mmToIn(STD_END_MM),
      sourceUrl: "",
      note: "Typed-in size. Measure a label on the roll with a ruler first.",
    },
  };
}

// ── Geometry helpers ────────────────────────────────────────────────────────

/** Inches → whole printer dots (the head cannot print part of a dot). */
export function inToDots(inches: number, dpi: number): number {
  return Math.round(inches * dpi);
}

export function dotsToIn(dots: number, dpi: number): number {
  return dots / dpi;
}

/** Snap a length to the nearest whole dot, returned in inches. */
export function snapIn(inches: number, dpi: number): number {
  return dotsToIn(inToDots(inches, dpi), dpi);
}

/** 1.5 → `1.5″`, 2.25 → `2.25″`, 0.5625 → `0.563″`. */
export function fmtIn(inches: number): string {
  const r = Math.round(inches * 1000) / 1000;
  return `${r}″`;
}

/** Whole millimetres, e.g. 2.441 → "62". */
export function mmText(inches: number): string {
  return String(Math.round(inches * 25.4 * 10) / 10);
}

export function stockSizeText(s: LabelStock): string {
  return s.shape === "circle" ? `${fmtIn(s.acrossIn)} circle` : `${fmtIn(s.acrossIn)} × ${fmtIn(s.feedIn)}`;
}

/** Full-page CSS for a single label. Margin 0 so the browser never scales. */
export function pageCss(s: LabelStock): string {
  return `@page { size: ${s.acrossIn}in ${s.feedIn}in; margin: 0; }`;
}

/**
 * Extra design inset kept clear inside Brother's unprintable edge. Not a
 * vendor spec — a design choice (Brother recommends designing with a margin):
 * 1/32″ ≈ 9 dots at 300 dpi.
 */
export const SAFE_INSET_IN = 0.03125;

/** The strip on each side / each end the printer cannot reach (0 for an unknown stock). */
export function unprintableIn(s: LabelStock): { sideIn: number; endIn: number } {
  return { sideIn: s.edgeIn ?? 0, endIn: s.endIn ?? 0 };
}

export function printableArea(s: LabelStock, dpi: number): { widthIn: number; heightIn: number; widthDots: number; heightDots: number } {
  // A circle's usable area is the inscribed square.
  const side = s.shape === "circle" ? s.acrossIn / Math.SQRT2 : null;
  const u = unprintableIn(s);
  const w = (side ?? s.acrossIn - 2 * u.sideIn) - 2 * SAFE_INSET_IN;
  const h = (side ?? s.feedIn - 2 * u.endIn) - 2 * SAFE_INSET_IN;
  return { widthIn: w, heightIn: h, widthDots: inToDots(w, dpi), heightDots: inToDots(h, dpi) };
}

// ── Fit check ───────────────────────────────────────────────────────────────

function worst(a: FitSeverity, b: FitSeverity): FitSeverity {
  const rank: Record<FitSeverity, number> = { ok: 0, warn: 1, block: 2 };
  return rank[a] >= rank[b] ? a : b;
}

/** Can this printer physically feed this stock? */
export function checkStockFit(stock: LabelStock, printer: PrinterProfile): FitResult {
  const messages: FitMessage[] = [];
  const across = stock.acrossIn * (stock.across ?? 1);
  const tol = 0.005;
  if (printer.minAcrossIn != null && across < printer.minAcrossIn - tol) {
    messages.push({
      severity: "block",
      code: "too_narrow",
      text: `${stockSizeText(stock)} is too narrow for the ${printer.name}. It takes rolls ${fmtIn(printer.minAcrossIn)}–${fmtIn(printer.maxAcrossIn ?? printer.minAcrossIn)} wide.`,
    });
  }
  if (printer.maxAcrossIn != null && across > printer.maxAcrossIn + tol) {
    messages.push({
      severity: "block",
      code: "too_wide",
      text: `${stockSizeText(stock)} is too wide for the ${printer.name} (max ${fmtIn(printer.maxAcrossIn)}).`,
    });
  }
  if ((stock.across ?? 1) > 1) {
    messages.push({
      severity: "warn",
      code: "multi_across",
      text: `This roll has ${stock.across} labels side by side. The Label Studio prints one label per page, so only one of each row is used.`,
    });
  }
  if (stock.caution && printer.nativeVendors.includes("brother")) {
    messages.push({ severity: "warn", code: "stock_caution", text: stock.caution });
  }
  if (printer.nativeVendors.length > 0 && stock.vendor !== "custom" && !printer.nativeVendors.includes(stock.vendor)) {
    messages.push({
      severity: "warn",
      code: "not_native",
      text: `${VENDOR_LABEL[stock.vendor]} stock is not on ${printer.name}'s compatible list. Test one roll first.`,
    });
  }
  if (stock.vendor === "custom" && printer.nativeVendors.includes("brother")) {
    const matches = rollWidthsIn().some((w) => Math.abs(w - stock.acrossIn) < 0.02);
    messages.push({
      severity: "warn",
      code: "custom_media",
      text: matches
        ? "Typed-in size: load a genuine Brother DK roll this wide, and set the same paper size in the print dialog."
        : `No Brother DK roll is ${fmtIn(stock.acrossIn)} wide. Continuous rolls come ${rollWidthsIn().map((w) => fmtIn(w)).join(", ")} wide — measure your roll.`,
    });
  }
  const severity = messages.reduce<FitSeverity>((acc, m) => worst(acc, m.severity), "ok");
  return { severity, messages };
}

/** Catalogue filtered/sorted for a picker: printable stock first, then by size. */
export function stockForPicker(printer: PrinterProfile, form: StockForm | "all" = "all"): Array<{ stock: LabelStock; fit: FitResult }> {
  const rank: Record<FitSeverity, number> = { ok: 0, warn: 1, block: 2 };
  return LABEL_STOCK.filter((s) => form === "all" || s.form === form)
    .map((stock) => ({ stock, fit: checkStockFit(stock, printer) }))
    .sort(
      (a, b) =>
        rank[a.fit.severity] - rank[b.fit.severity] ||
        Number(b.stock.id === "dk-2205") - Number(a.stock.id === "dk-2205") ||
        a.stock.acrossIn * a.stock.feedIn - b.stock.acrossIn * b.stock.feedIn ||
        a.stock.id.localeCompare(b.stock.id),
    );
}

// ── Self-tests ──────────────────────────────────────────────────────────────

export function __runLabelStockTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (cond: boolean, msg: string) => {
    if (cond) passed += 1;
    else {
      failed += 1;
      console.error("FAIL label-stock-core:", msg);
    }
  };
  const P = BROTHER_QL1110NWB;

  // Catalogue integrity.
  const ids = new Set<string>();
  for (const s of LABEL_STOCK) {
    ok(!ids.has(s.id), `unique id ${s.id}`);
    ids.add(s.id);
    ok(s.acrossIn > 0 && s.feedIn > 0, `positive size ${s.id}`);
    ok(/^https:\/\//.test(s.sourceUrl), `source url ${s.id}`);
    ok(s.shape !== "circle" || s.acrossIn === s.feedIn, `circle is square ${s.id}`);
    ok(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(s.id), `id fits label_templates check ${s.id}`);
    ok(s.vendor === "brother" && checkStockFit(s, P).severity !== "block", `every DK roll fits the QL-1110 ${s.id}`);
    ok(s.edgeIn > 0 && s.endIn > 0 && printableArea(s, 300).widthIn > 0, `printable area ${s.id}`);
  }
  ok(LABEL_STOCK.length >= 31, "catalogue has every verified DK size");
  ok(LABEL_STOCK.filter((s) => s.form === "continuous").length >= 14 && LABEL_STOCK.filter((s) => s.form === "die-cut").length >= 14, "both forms");
  ok(P.sourceUrls.every((u) => u.startsWith("https://")) && P.dpi === 300, "printer 300 dpi + sources");
  ok(!LABEL_STOCK.some((s) => /rollo|dymo|zebra|^ol-/.test(s.id)), "no Rollo-era stock left");

  // DK-2205: 62 mm = 2.441″ across, 1.5 mm each side unprintable (raster ref: 58.9 mm / 696 dots printable).
  const d = stockById("dk-2205")!;
  ok(d.form === "continuous" && d.acrossIn === 2.441 && d.feedIn === CONTINUOUS_DEFAULT_IN, "DK-2205 defaults");
  const pa = printableArea({ ...d, acrossIn: 62 / 25.4, edgeIn: 1.5 / 25.4 }, 300);
  ok(Math.abs(pa.widthIn + 2 * SAFE_INSET_IN - 59 / 25.4) < 1e-9 && Math.abs(inToDots(59 / 25.4, 300) - 697) <= 1, "62 mm printable ≈ 696 dots");
  ok(stockById("dk-1209")!.acrossIn === 2.441 && stockById("dk-1209")!.feedIn === 1.142, "DK-1209 is 62 across × 29 feed");
  ok(stockById("dk-1247")!.edgeIn === mmToIn(1), "DK-1247 1 mm edge");
  ok(checkStockFit(stockById("dk-2251")!, P).messages.some((m) => m.code === "stock_caution"), "two-colour roll warned");

  // Continuous lengths.
  const c2 = continuousStock(d, 2.5);
  ok(c2.id === "dk-2205-l2.5" && c2.feedIn === 2.5 && c2.acrossIn === d.acrossIn, "continuous length id");
  ok(stockById("dk-2205-l2.5")?.feedIn === 2.5, "continuous id round-trips");
  ok(continuousStock(c2, 3).id === "dk-2205-l3", "re-length from a cut stock");
  ok(continuousStock(d, 0.2).feedIn === CONTINUOUS_MIN_IN && continuousStock(d, 99).feedIn === CONTINUOUS_MAX_IN, "length clamped 1″–12″");
  ok(continuousStock(d, CONTINUOUS_DEFAULT_IN) === d, "default length = base");
  ok(stockById("dk-2205-l0.5") === null && stockById("dk-1209-l2") === null, "bad length / die-cut length rejected");
  ok(continuousStock(stockById("dk-1209")!, 3).id === "dk-1209", "die-cut ignores length");

  // Printer limits (brother-usa: max 4.09″; narrowest roll 12 mm).
  const wide = customStock(4.5, 2);
  ok(wide.ok && checkStockFit(wide.stock, P).messages.some((m) => m.code === "too_wide"), "4.5in blocked as too wide");
  const narrow = customStock(0.47, 1);
  ok(narrow.ok && checkStockFit(narrow.stock, P).severity !== "block", "0.47 inclusive lower bound");
  const c62 = customStock(2.441, 3);
  ok(c62.ok && checkStockFit(c62.stock, P).messages.some((m) => m.code === "custom_media" && m.text.includes("genuine")), "custom on a real roll width");
  const odd = customStock(3, 1);
  ok(odd.ok && checkStockFit(odd.stock, P).messages.some((m) => m.text.includes("No Brother DK roll")), "custom width with no roll warned");

  // Generic printer: no width check.
  ok(checkStockFit(stockById("dk-2214")!, genericPrinter(300)).severity === "ok", "generic printer accepts anything");
  ok(printerById("nope").id === "brother-ql1110nwb" && printerById("rollo-x1040").id === "brother-ql1110nwb", "unknown / retired printer → Brother");
  ok(printerById("generic-203").dpi === 203, "generic 203 lookup");

  // Custom parsing.
  ok(!customStock(0.2, 1).ok, "too small rejected");
  ok(!customStock(13, 1).ok, "too large rejected");
  ok(!customStock(Number.NaN, 1).ok, "NaN rejected");
  const c = customStock(2.25, 1.25);
  ok(c.ok && c.stock.id === "custom-2.25x1.25", "custom id");
  ok(stockById("custom-2.25x1.25")?.feedIn === 1.25, "custom id round-trips");
  ok(stockById("custom-2x13")?.id == null, "out-of-range custom id → null");
  const circ = customStock(2, 3, "circle");
  ok(circ.ok && circ.stock.feedIn === 2 && circ.stock.id === "custom-2x2-circle", "custom circle forced square");
  ok(stockById("garbage") === null && stockById(null) === null && stockById("rollo-4x6") === null, "unknown / Rollo id null");

  // Geometry.
  ok(inToDots(4, 300) === 1200 && inToDots(2.441, 300) === 732, "dots at 300 dpi (62 mm = 732 dots, raster ref)");
  ok(snapIn(1, 300) === 1, "snap exact");
  ok(Math.abs(snapIn(0.01, 300) - 3 / 300) < 1e-12, "snap 10 mil to 3 dots");
  const pc = printableArea(stockById("dk-1207")!, 300);
  ok(pc.widthIn < 1.6 && pc.widthIn > 1.4, "circle uses inscribed square");
  ok(pageCss(c2) === "@page { size: 2.441in 2.5in; margin: 0; }", "page css");
  ok(stockSizeText(stockById("dk-1218")!) === "0.945″ circle", "fmt circle");
  ok(mmText(2.441) === "62" && mmText(4.079) === "103.6", "mm text");

  // Picker: DK-2205 first; form filter.
  const pick = stockForPicker(P);
  ok(pick[0].stock.id === "dk-2205", "everyday roll first");
  ok(stockForPicker(P, "die-cut").every((p) => p.stock.form === "die-cut"), "form filter");

  return { passed, failed };
}
