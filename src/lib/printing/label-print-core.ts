/**
 * D191 — Label print geometry & per-device calibration (pure).
 *
 * Owner (D191): "I tested the 2x1" labels, it prints two labels, the first
 * blank, the second nearly prints off the bottom of the label."
 *
 * Root cause (researched, docs/brother-label-printing.md § Troubleshooting):
 * Chromium rotates a print job 90° whenever the CSS page is WIDER than it is
 * TALL (Chromium issue 372435414, "Prints are rotated with 90 degree if the page
 * width is larger than the page height" — reported for a 60×50 mm label on a
 * thermal printer; Firefox and Acrobat print the same file correctly). A 2″×1″
 * label sent as a 2-wide × 1-tall page therefore reaches the printer as a
 * 1-wide × 2-tall image: it runs across two labels, the first mostly blank and
 * the second cut off at the bottom — exactly what was reported.
 *
 * The fix is to never hand Chrome a landscape page for a wide label: send a
 * PORTRAIT page (feed × across) with the artwork pre-rotated, so Chrome has
 * nothing to rotate. Drivers differ, so every device can also choose the
 * orientation by hand, nudge the image (offset), shrink it a touch (scale),
 * and print a calibration label that shows edges, centre and direction.
 *
 * D196: on the decommissioned Rollo the turned page itself printed sideways,
 * so Auto sends every label STRAIGHT — a page exactly the label's size. That
 * is also what Brother's driver expects (D288, Brother QL-1110NWBC): the
 * driver's Paper Size must be the roll (die-cut) or the roll width × chosen
 * length (continuous), and the page sent must match it. The turned pages stay
 * as manual options for a driver that does turn wide pages (Chromium issue
 * 372435414). Brother setup (driver, paper sizes, Cut Every / Cut at end) is
 * in brotherSetupSteps(); sources in docs/brother-label-printing.md.
 *
 * Everything here is deterministic and self-tested; the component only stores
 * the choice and renders the CSS/SVG these functions return.
 */
import { BROTHER_QL1110NWB, continuousStock, customStock, mmText, stockById, stockSizeText, unprintableIn, type LabelStock, type PrinterProfile } from "./label-stock-core";

// ── Calibration (per device, per label size) ────────────────────────────────

/**
 * - auto:     D196: the page is exactly the label (same as straight). This is
 *             what the Brother driver's paper size and the Mac custom size
 *             expect.
 * - straight: page exactly as the label (across × feed), no rotation.
 * - rotate_cw / rotate_ccw: send a tall page with the artwork turned
 *             clockwise / counter-clockwise, for a driver that turns wide pages
 *             itself (Chromium issue 372435414). Use the direction test to
 *             find out.
 */
export type PrintOrientation = "auto" | "straight" | "rotate_cw" | "rotate_ccw";

export type PrintCalibration = {
  orientation: PrintOrientation;
  /** Move the image right (+) / left (−) on the label, inches. */
  offsetXIn: number;
  /** Move the image down (+) / up (−) on the label, inches. */
  offsetYIn: number;
  /** Shrink/grow the whole image about its centre, percent. */
  scalePct: number;
};

export const ORIENTATIONS: readonly PrintOrientation[] = ["auto", "straight", "rotate_cw", "rotate_ccw"];
export const OFFSET_MAX_IN = 0.25;
export const OFFSET_STEP_IN = 0.01;
export const SCALE_MIN_PCT = 85;
export const SCALE_MAX_PCT = 105;

export const DEFAULT_CALIBRATION: PrintCalibration = { orientation: "auto", offsetXIn: 0, offsetYIn: 0, scalePct: 100 };

export const ORIENTATION_LABEL: Record<PrintOrientation, string> = {
  auto: "Auto (recommended)",
  straight: "Straight",
  rotate_cw: "Turned ↻",
  rotate_ccw: "Turned ↺",
};


function clampNum(raw: unknown, lo: number, hi: number, d: number, step: number): number {
  const n = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
  if (!Number.isFinite(n)) return d;
  const c = Math.min(hi, Math.max(lo, n));
  const v = Math.round(Math.round(c / step) * step * 1000) / 1000;
  return v === 0 ? 0 : v; // never -0
}

/** Coerce anything (localStorage, a hand-edited value) into a valid calibration. */
export function sanitizeCalibration(raw: unknown): PrintCalibration {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const orientation = typeof r.orientation === "string" && (ORIENTATIONS as readonly string[]).includes(r.orientation) ? (r.orientation as PrintOrientation) : "auto";
  return {
    orientation,
    offsetXIn: clampNum(r.offsetXIn, -OFFSET_MAX_IN, OFFSET_MAX_IN, 0, OFFSET_STEP_IN),
    offsetYIn: clampNum(r.offsetYIn, -OFFSET_MAX_IN, OFFSET_MAX_IN, 0, OFFSET_STEP_IN),
    scalePct: clampNum(r.scalePct, SCALE_MIN_PCT, SCALE_MAX_PCT, 100, 1),
  };
}

export function isDefaultCalibration(c: PrintCalibration): boolean {
  return c.orientation === "auto" && c.offsetXIn === 0 && c.offsetYIn === 0 && c.scalePct === 100;
}

/**
 * localStorage key for this device's calibration map (stockId → calibration).
 * D196 bumped v1 → v2: nudges saved while D191 sent a turned page were tuned
 * for the wrong direction, so every computer starts fresh on Auto (straight).
 */
export const CALIBRATION_STORAGE_KEY = "gw.labelStudio.v2.calibration";

/** Pick one stock's calibration out of the stored map (sanitised). */
export function calibrationFor(map: unknown, stockId: string): PrintCalibration {
  const m = (map && typeof map === "object" ? map : {}) as Record<string, unknown>;
  return sanitizeCalibration(Object.prototype.hasOwnProperty.call(m, stockId) ? m[stockId] : null);
}

/** Return a new map with this stock's calibration set (defaults are removed, keeps the map small). */
export function withCalibration(map: unknown, stockId: string, c: PrintCalibration): Record<string, PrintCalibration> {
  const m = (map && typeof map === "object" ? map : {}) as Record<string, unknown>;
  const out: Record<string, PrintCalibration> = {};
  let n = 0;
  for (const [k, v] of Object.entries(m)) {
    if (k === stockId || n >= 60 || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(k)) continue;
    out[k] = sanitizeCalibration(v);
    n += 1;
  }
  const s = sanitizeCalibration(c);
  if (!isDefaultCalibration(s)) out[stockId] = s;
  return out;
}

// ── Page geometry ──────────────────────────────────────────────────────────

export type ResolvedOrientation = Exclude<PrintOrientation, "auto">;

/** A label is "wide" when it is wider across the roll than it is long. */
export function isWideLabel(stock: LabelStock): boolean {
  return stock.acrossIn > stock.feedIn + 1e-9;
}

export function resolveOrientation(stock: LabelStock, c: PrintCalibration): ResolvedOrientation {
  void stock;
  // D196: Auto = straight for every size (see the header). The turned pages
  // made a 2×1 print sideways across two labels on the old printer.
  if (c.orientation !== "auto") return c.orientation;
  return "straight";
}

export type PageGeometry = {
  orientation: ResolvedOrientation;
  /** The CSS page the browser sees (portrait whenever rotated). */
  pageWIn: number;
  pageHIn: number;
  /** The label artwork's own size (across × feed). */
  artWIn: number;
  artHIn: number;
  /** CSS transform placing the artwork on the page (origin top-left). */
  transform: string;
  /** True when the browser page is wider than tall (the risky case). */
  landscapePage: boolean;
};

const r4 = (n: number) => {
  const v = Math.round(n * 10000) / 10000;
  return Object.is(v, -0) ? 0 : v;
};

/**
 * Where the artwork lands on the page. Composition (applied to the artwork
 * right-to-left): nudge in the label's own frame → rotate onto the portrait
 * page → scale about the page centre.
 */
export function pageGeometry(stock: LabelStock, calibration: PrintCalibration): PageGeometry {
  const c = sanitizeCalibration(calibration);
  const o = resolveOrientation(stock, c);
  const W = stock.acrossIn;
  const H = stock.feedIn;
  const rotated = o !== "straight";
  const pw = rotated ? H : W;
  const ph = rotated ? W : H;
  const s = c.scalePct / 100;
  const parts: string[] = [];
  if (Math.abs(s - 1) > 1e-9) parts.push(`translate(${r4(((1 - s) * pw) / 2)}in,${r4(((1 - s) * ph) / 2)}in) scale(${r4(s)})`);
  if (o === "rotate_cw") parts.push(`translate(${r4(H)}in,0in) rotate(90deg)`);
  if (o === "rotate_ccw") parts.push(`translate(0in,${r4(W)}in) rotate(-90deg)`);
  if (c.offsetXIn !== 0 || c.offsetYIn !== 0) parts.push(`translate(${r4(c.offsetXIn)}in,${r4(c.offsetYIn)}in)`);
  return {
    orientation: o,
    pageWIn: pw,
    pageHIn: ph,
    artWIn: W,
    artHIn: H,
    transform: parts.length ? parts.join(" ") : "none",
    landscapePage: pw > ph + 1e-9,
  };
}

/**
 * Map a point on the artwork (label frame, inches) to the page — the same
 * maths the CSS transform performs. Used by the self-tests to prove every
 * corner lands inside the page.
 */
export function mapPoint(g: PageGeometry, c: PrintCalibration, x: number, y: number): { x: number; y: number } {
  const cal = sanitizeCalibration(c);
  let px = x + cal.offsetXIn;
  let py = y + cal.offsetYIn;
  if (g.orientation === "rotate_cw") [px, py] = [g.artHIn - py, px];
  else if (g.orientation === "rotate_ccw") [px, py] = [py, g.artWIn - px];
  const s = cal.scalePct / 100;
  return { x: r4(px * s + ((1 - s) * g.pageWIn) / 2), y: r4(py * s + ((1 - s) * g.pageHIn) / 2) };
}

/** Class on the print portal (direct child of <body>). */
export const PRINT_ROOT_CLASS = "gw-label-print-root";

/**
 * Print CSS for one job. The page is sized from the geometry (portrait when
 * rotated); margin 0 is marked !important so the admin-wide
 * `@media print { @page { margin: 8mm } }` (globals.css, for pick tickets) can
 * never add a margin around a label. Each page box is a hair (0.01″) shorter
 * than the page so rounding can never spill one label onto a second page —
 * the "extra blank label" symptom. The last page has no break after it.
 */
export function printCss(stock: LabelStock, calibration: PrintCalibration = DEFAULT_CALIBRATION): string {
  const g = pageGeometry(stock, calibration);
  const pw = `${r4(g.pageWIn)}in`;
  const ph = `${r4(g.pageHIn)}in`;
  const boxH = `${r4(Math.max(0.1, g.pageHIn - 0.01))}in`;
  const aw = `${r4(g.artWIn)}in`;
  const ah = `${r4(g.artHIn)}in`;
  return [
    `@page { size: ${pw} ${ph}; margin: 0 !important; }`,
    `.${PRINT_ROOT_CLASS}{display:none}`,
    "@media print{",
    "html,body{margin:0!important;padding:0!important;background:#fff!important;width:auto!important;height:auto!important;min-height:0!important;overflow:visible!important}",
    `body>*:not(.${PRINT_ROOT_CLASS}){display:none!important}`,
    `.${PRINT_ROOT_CLASS}{display:block!important;margin:0!important;padding:0!important}`,
    `.${PRINT_ROOT_CLASS} .gw-label-page{position:relative;width:${pw};height:${boxH};margin:0;padding:0;overflow:hidden;break-after:page;page-break-after:always;break-inside:avoid}`,
    `.${PRINT_ROOT_CLASS} .gw-label-page:last-child{break-after:auto;page-break-after:auto}`,
    `.${PRINT_ROOT_CLASS} .gw-label-art{position:absolute;left:0;top:0;width:${aw};height:${ah};transform-origin:0 0;transform:${g.transform}}`,
    `.${PRINT_ROOT_CLASS} .gw-label-art svg{display:block;width:${aw};height:${ah}}`,
    "*{-webkit-print-color-adjust:exact;print-color-adjust:exact}",
    "}",
  ].join("");
}

// ── Calibration (test) label ───────────────────────────────────────────────

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * A test label at the stock's own size: a border just inside the area the
 * printer can reach (Brother's unprintable edge + 0.03″),
 * corner brackets, a centre cross, 0.1″ ruler ticks along the top and left,
 * "TOP" + an arrow, the size, and the active settings. Print one: if the
 * border is complete and the cross is centred, every label will land right.
 */
export function testLabelSvg(stock: LabelStock, calibration: PrintCalibration, printer: PrinterProfile = BROTHER_QL1110NWB): string {
  const W = stock.acrossIn;
  const H = stock.feedIn;
  const U = 1000;
  const u = (n: number) => String(Math.round(n * U * 10) / 10);
  const g = pageGeometry(stock, calibration);
  const c = sanitizeCalibration(calibration);
  const p: string[] = [];
  const sw = 0.012;
  const un = unprintableIn(stock);
  const inset = 0.03 + Math.max(un.sideIn, un.endIn);
  p.push(`<rect x="0" y="0" width="${u(W)}" height="${u(H)}" fill="#fff"/>`);
  if (stock.shape === "circle") {
    p.push(`<circle cx="${u(W / 2)}" cy="${u(H / 2)}" r="${u(W / 2 - inset)}" fill="none" stroke="#000" stroke-width="${u(sw)}"/>`);
  } else {
    p.push(`<rect x="${u(inset)}" y="${u(inset)}" width="${u(W - 2 * inset)}" height="${u(H - 2 * inset)}" fill="none" stroke="#000" stroke-width="${u(sw)}"/>`);
    const b = Math.min(W, H) * 0.18;
    for (const [x, y, dx, dy] of [
      [inset, inset, 1, 1],
      [W - inset, inset, -1, 1],
      [inset, H - inset, 1, -1],
      [W - inset, H - inset, -1, -1],
    ] as const) {
      p.push(`<path d="M${u(x)} ${u(y + dy * b)} L${u(x)} ${u(y)} L${u(x + dx * b)} ${u(y)}" fill="none" stroke="#000" stroke-width="${u(sw * 3)}"/>`);
    }
    // Ruler ticks every 0.1″ (longer every 0.5″) along the top and left.
    for (let i = 1; i * 0.1 < W - inset; i++) {
      const x = i * 0.1;
      const len = i % 5 === 0 ? 0.09 : 0.045;
      p.push(`<line x1="${u(x)}" y1="${u(inset)}" x2="${u(x)}" y2="${u(inset + len)}" stroke="#000" stroke-width="${u(sw)}"/>`);
    }
    for (let i = 1; i * 0.1 < H - inset; i++) {
      const y = i * 0.1;
      const len = i % 5 === 0 ? 0.09 : 0.045;
      p.push(`<line x1="${u(inset)}" y1="${u(y)}" x2="${u(inset + len)}" y2="${u(y)}" stroke="#000" stroke-width="${u(sw)}"/>`);
    }
  }
  // Centre cross.
  const cx = W / 2;
  const cy = H / 2;
  const arm = Math.min(W, H) * 0.12;
  p.push(`<line x1="${u(cx - arm)}" y1="${u(cy)}" x2="${u(cx + arm)}" y2="${u(cy)}" stroke="#000" stroke-width="${u(sw)}"/>`);
  p.push(`<line x1="${u(cx)}" y1="${u(cy - arm)}" x2="${u(cx)}" y2="${u(cy + arm)}" stroke="#000" stroke-width="${u(sw)}"/>`);
  // Text: TOP ▲, size, settings.
  const big = Math.max(0.07, Math.min(0.2, H * 0.13));
  const small = Math.max(0.05, Math.min(0.11, H * 0.075));
  const font = `font-family="Arial, Helvetica, sans-serif" text-anchor="middle" fill="#000"`;
  p.push(`<text x="${u(cx)}" y="${u(inset + 0.1 + big)}" ${font} font-size="${u(big)}" font-weight="700">▲ TOP ▲</text>`);
  const lines = [
    `${stockSizeText(stock)} · ${printer.dpi} dpi`,
    `${ORIENTATION_LABEL[c.orientation]}${c.orientation === "auto" ? ` → ${ORIENTATION_LABEL[g.orientation]}` : ""}`,
    `Nudge ${c.offsetXIn >= 0 ? "+" : ""}${c.offsetXIn.toFixed(2)}″ / ${c.offsetYIn >= 0 ? "+" : ""}${c.offsetYIn.toFixed(2)}″ · ${c.scalePct}%`,
  ];
  const startY = H - inset - 0.06 - small * (lines.length - 1) * 1.2;
  lines.forEach((t, i) => {
    p.push(`<text x="${u(cx)}" y="${u(startY + i * small * 1.2)}" ${font} font-size="${u(small)}">${esc(t)}</text>`);
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}in" height="${H}in" viewBox="0 0 ${u(W)} ${u(H)}" role="img" aria-label="Printer test label">${p.join("")}</svg>`;
}

// ── Setup guidance ─────────────────────────────────────────────────────────

export type ClientOs = "mac" | "windows" | "chromeos" | "ios" | "android" | "other";

/** Best-effort OS from navigator.userAgent / platform (no fingerprinting beyond this). */
export function detectOs(userAgent: string, platform = ""): ClientOs {
  const ua = `${userAgent} ${platform}`.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return "ios";
  if (/android/.test(ua)) return "android";
  if (/cros/.test(ua)) return "chromeos";
  if (/mac/.test(ua)) return "mac";
  if (/win/.test(ua)) return "windows";
  return "other";
}

function inchText(n: number): string {
  return `${Math.round(n * 1000) / 1000}`;
}

/** The paper-size name we tell staff to create, e.g. "GW 62x38mm". */
export function paperSizeName(stock: LabelStock): string {
  return `GW ${mmText(stock.acrossIn)}x${mmText(stock.feedIn)}mm`;
}

/**
 * The exact print-dialog settings for this label on this OS, given how the
 * page will be sent. When the page is rotated (portrait), the paper size the
 * driver needs is still the label's real size; the orientation line says so.
 */
export function dialogSteps(os: ClientOs, stock: LabelStock, printer: PrinterProfile, g: PageGeometry): string[] {
  const size = `${inchText(stock.acrossIn)}″ wide × ${inchText(stock.feedIn)}″ tall`;
  const mm = `${mmText(stock.acrossIn)} × ${mmText(stock.feedIn)} mm`;
  const cont = stock.form === "continuous";
  const steps: string[] = [`Printer: ${printer.name}.`];
  if (os === "mac") {
    steps.push(
      `Paper size: press “Print using system dialog” (⌥⌘P), then Paper Size → Manage Custom Sizes… → + → width ${inchText(stock.acrossIn)} in, height ${inchText(stock.feedIn)} in, all four margins 0, Non-Printable Area “User defined”. Name it “${paperSizeName(stock)}”.`,
    );
    steps.push(
      cont
        ? "Cutting: Media & Quality (or Finishing) → turn on “Cut at the end of job” / Auto Cut so the tape is cut after the label(s)."
        : "Cutting: die-cut labels need no cut — leave Auto Cut off.",
    );
  } else if (os === "windows") {
    steps.push(`Paper size: ${paperSizeName(stock)} (${mm}). If it isn't in the list, add it once in the Brother driver (Windows: one-time printer setup).`);
    steps.push(cont ? "Cutting: in Preferences → Basic, tick “Cut Every” 1 label." : "Cutting: in Preferences → Basic, clear “Cut Every” (die-cut labels are already separate).");
  } else {
    steps.push(`Paper size: ${size} (${mm}).`);
  }
  steps.push("Margins: None. Scale: Default / 100% (Actual size) — not “Fit to page”.");
  steps.push("Turn off “Headers and footers”; “Background graphics” on.");
  if (g.orientation !== "straight") {
    steps.push("Layout: leave Portrait. The studio already turned the artwork (Turned mode, for drivers that turn wide pages; Chromium issue 372435414).");
  } else {
    steps.push("Layout: if Chrome shows a Layout choice, leave it as it is. The page is already the label's exact size.");
  }
  return steps;
}

/**
 * D288: Brother QL-1110NWBC one-time setup per computer (Brother user guide
 * docp100364 + Shipmondo's Brother custom-size articles), then step "paper
 * size" once per new label size. Windows uses the Brother driver's
 * Continuous Tape Format; Mac uses a Custom Paper Size in the system dialog.
 */
export function brotherSetupSteps(os: ClientOs, stock: LabelStock): string[] {
  const wmm = mmText(stock.acrossIn);
  const hmm = mmText(stock.feedIn);
  const name = paperSizeName(stock);
  const cont = stock.form === "continuous";
  const roll = `${stock.partNumber}${cont ? ` (${wmm} mm continuous)` : ` (${wmm} × ${hmm} mm die-cut)`}`;
  if (os === "mac") {
    return [
      "Download the QL-1110NWB driver for macOS from support.brother.com (Downloads → your macOS version → “Printer Driver”), open the DMG and install it. AirPrint alone can't make custom label sizes.",
      "Connect the printer to the store Wi-Fi (Wi-Fi button / WPS, or Brother's Wireless Setup Wizard), or plug in USB. System Settings → Printers & Scanners → Add Printer → pick “Brother QL-1110NWB” and make sure Use shows the Brother QL-1110NWB driver (not AirPrint).",
      `Load the ${roll} roll: open the DK roll compartment, drop the roll in so the label feeds from the bottom, close the cover; the printer feeds and cuts the end.`,
      `In Chrome press 🎯 Print test label, then ⌥⌘P (system dialog) → Printer: Brother QL-1110NWB → Paper Size → Manage Custom Sizes… → + → name “${name}”, width ${inchText(stock.acrossIn)} in (${wmm} mm), height ${inchText(stock.feedIn)} in (${hmm} mm), margins 0 → OK. Choose ${name}.`,
      cont ? "Media & Quality / Finishing → “Cut at the end of job” on (macOS cuts once per job, not between labels — print one label per job if you want each one separate)." : "Leave Auto Cut / Cut at end off for die-cut labels.",
      "Scale 100%, then Print. Save these as a Preset (“Brother label”) so next time it's one click.",
    ];
  }
  return [
    "Download the QL-1110NWB “Full Driver & Software Package” for Windows from support.brother.com and run it. Pick Wireless Network (or USB) when it asks how the printer connects — it finds the printer and adds it.",
    `Load the ${roll} roll: open the DK roll compartment, drop the roll in so the label feeds from the bottom, close the cover; the printer feeds and cuts the end.`,
    cont
      ? `Settings → Bluetooth & devices → Printers & scanners → Brother QL-1110NWB → Printing preferences → Advanced tab → Continuous Tape Format → Settings… → New: name “${name}”, Width ${wmm} mm, Length ${hmm} mm, Feed 3 mm → Add → Close.`
      : `Settings → Bluetooth & devices → Printers & scanners → Brother QL-1110NWB → Printing preferences → Basic tab → Paper Size: choose the ${wmm} mm × ${hmm} mm die-cut size (the driver already lists every DK die-cut roll).`,
    cont ? `Basic tab: Paper Size ${name}, tick “Cut Every” 1 label → Apply.` : "Basic tab: clear “Cut Every” → Apply.",
    "Other tab: leave “Adjust to 4\" shipping label” unticked unless you print 4″ shipping labels from a PDF.",
    `In the studio press 🎯 Print test label. In Chrome's dialog: Destination Brother QL-1110NWB, More settings → Paper size ${name}, Margins None, Scale Default.`,
  ];
}

/** What to try next for each symptom (all observable on the test label). */
export const SYMPTOM_FIXES: ReadonlyArray<{ symptom: string; fix: string }> = [
  {
    symptom: "The design comes out sideways, or runs across two labels",
    fix: "The printer got a page turned the wrong way. Set Orientation to Auto (it sends the label exactly its own size) and make sure the paper size in the dialog is this label, not the roll's 4″ or a different length. Print a 🎯 test label. Only if Auto is still sideways, try Turned ↻ / ↺.",
  },
  {
    symptom: "Two labels come out — the first blank, the second cut off",
    fix: "Check Chrome's Margins say None and the paper size is this label (on Mac pick your custom size in the system dialog, ⌥⌘P). Then print a 🎯 test label.",
  },
  {
    symptom: "The printer's light flashes red / nothing prints after Print",
    fix: "The paper size doesn't match the roll that's loaded (e.g. a die-cut size with a continuous roll in, or a 62 mm size with a 29 mm roll). Pick the size for the roll that's in the printer, press the Cutter button to clear, and print again.",
  },
  {
    symptom: "Continuous tape isn't cut between labels",
    fix: "Windows: Printing preferences → Basic → tick “Cut Every” 1 label. Mac: the driver only cuts at the end of a job (Media & Quality → Cut at the end of job); print one label per job if each must be separate.",
  },
  {
    symptom: "Everything is shifted / one edge is clipped",
    fix: "Brother can't print the outer 1.5 mm of the roll (3 mm at the ends of die-cut labels) — the studio keeps ink inside that already. Use Nudge for the rest: if the border is cut on the bottom, nudge up (−); cut on the right, nudge left (−). 0.01″ = 3 printer dots.",
  },
  {
    symptom: "Border is cut on every side / image too big",
    fix: "Set Scale to 97–98%, or check Scale is 100% (not Fit) in the dialog.",
  },
  {
    symptom: "Print is faint or the QR won't scan",
    fix: "Use genuine DK rolls (thermal paper faces out). Windows: Printing preferences → Advanced → raise Print Density / Quality. Make the QR larger (Fill) or pick a wider roll; clean the head with the Brother cleaning sheet if streaky.",
  },
];

// ── Self-tests ─────────────────────────────────────────────────────────────

export function __runLabelPrintTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (cond: boolean, msg: string) => {
    if (cond) passed += 1;
    else {
      failed += 1;
      console.error("FAIL label-print-core:", msg);
    }
  };
  const w0 = customStock(2, 1);
  const t0 = customStock(4, 6);
  if (!w0.ok || !t0.ok) throw new Error("custom stock");
  const wide = w0.stock;
  const tall = t0.stock;
  const sqR = customStock(2, 2, "rect");
  const sq = sqR.ok ? sqR.stock : tall;
  ok(sqR.ok, "custom 2x2 stock");
  const D = DEFAULT_CALIBRATION;

  // Sanitise.
  ok(JSON.stringify(sanitizeCalibration(null)) === JSON.stringify(D), "null → default");
  const s1 = sanitizeCalibration({ orientation: "rotate_ccw", offsetXIn: 0.333, offsetYIn: -9, scalePct: 200 });
  ok(s1.orientation === "rotate_ccw" && s1.offsetXIn === 0.25 && s1.offsetYIn === -0.25 && s1.scalePct === 105, "clamped");
  ok(sanitizeCalibration({ offsetXIn: "0.037" }).offsetXIn === 0.04, "rounded to 0.01 step");
  ok(sanitizeCalibration({ orientation: "sideways", scalePct: "x" }).orientation === "auto" && sanitizeCalibration({ scalePct: "x" }).scalePct === 100, "junk → default");
  ok(sanitizeCalibration({ offsetYIn: -0.001 }).offsetYIn === 0 && !Object.is(sanitizeCalibration({ offsetYIn: -0.001 }).offsetYIn, -0), "no negative zero");
  ok(isDefaultCalibration(D) && !isDefaultCalibration({ ...D, scalePct: 99 }), "isDefault");

  // Storage map.
  const m1 = withCalibration({}, "dk-2205-l2", { ...D, offsetYIn: -0.03 });
  ok(calibrationFor(m1, "dk-2205-l2").offsetYIn === -0.03 && calibrationFor(m1, "dk-1209").offsetYIn === 0, "per-stock map");
  ok(!("dk-2205-l2" in withCalibration(m1, "dk-2205-l2", D)), "default removes entry");
  ok(Object.keys(withCalibration({ "<bad>": {}, ok1: { scalePct: 98 } }, "x", D)).join() === "ok1", "bad keys dropped");
  ok(calibrationFor("garbage", "x").orientation === "auto" && calibrationFor({ toString: 1 }, "toString").orientation === "auto", "garbage map safe");

  // Orientation.
  ok(isWideLabel(wide) && !isWideLabel(tall) && !isWideLabel(sq), "wide detection");
  ok(resolveOrientation(wide, D) === "straight", "D196: auto sends wide labels straight (owner photo: the turned page ran across two labels)");
  ok(resolveOrientation(tall, D) === "straight" && resolveOrientation(sq, D) === "straight", "auto leaves tall/square");
  ok(resolveOrientation(wide, { ...D, orientation: "straight" }) === "straight", "manual straight");

  // Geometry: wide + auto = the label's own 2×1 page (D196).
  const g0 = pageGeometry(wide, D);
  ok(g0.pageWIn === 2 && g0.pageHIn === 1 && g0.transform === "none", "D196: 2x1 auto = 2x1 page, no transform");
  ok(printCss(wide).includes("@page { size: 2in 1in; margin: 0 !important; }"), "D196: 2x1 auto css page is the label size");
  // Turned ↻ (manual): portrait page 1×2.
  const g1 = pageGeometry(wide, { ...D, orientation: "rotate_cw" });
  ok(g1.pageWIn === 1 && g1.pageHIn === 2 && !g1.landscapePage, "2x1 goes out as a 1x2 portrait page");
  ok(g1.transform === "translate(1in,0in) rotate(90deg)", `cw transform (${g1.transform})`);
  const g2 = pageGeometry(wide, { ...D, orientation: "straight" });
  ok(g2.pageWIn === 2 && g2.pageHIn === 1 && g2.landscapePage && g2.transform === "none", "straight 2x1 is landscape, no transform");
  const g3 = pageGeometry(tall, D);
  ok(g3.pageWIn === 4 && g3.pageHIn === 6 && g3.transform === "none", "4x6 unchanged");
  const g4 = pageGeometry(wide, { ...D, orientation: "rotate_ccw" });
  ok(g4.transform === "translate(0in,2in) rotate(-90deg)", "ccw transform");

  // Every corner of the artwork lands on the page corners (no clipping).
  const corners = (g: PageGeometry, c: PrintCalibration) =>
    [
      [0, 0],
      [g.artWIn, 0],
      [0, g.artHIn],
      [g.artWIn, g.artHIn],
    ].map(([x, y]) => mapPoint(g, c, x, y));
  const inPage = (g: PageGeometry, pts: Array<{ x: number; y: number }>) => pts.every((p) => p.x >= -1e-6 && p.y >= -1e-6 && p.x <= g.pageWIn + 1e-6 && p.y <= g.pageHIn + 1e-6);
  for (const o of ORIENTATIONS) {
    for (const st of [wide, tall, sq]) {
      const c = { ...D, orientation: o };
      const g = pageGeometry(st, c);
      ok(inPage(g, corners(g, c)), `corners inside page (${st.id}, ${o})`);
    }
  }
  // CW: the label's top-left ends up at the page's top-right; label "up" faces page-right.
  const tl = mapPoint(g1, D, 0, 0);
  ok(tl.x === 1 && tl.y === 0, "cw: label top-left → page top-right");
  const tr = mapPoint(g1, D, 2, 0);
  ok(tr.x === 1 && tr.y === 2, "cw: label top-right → page bottom-right");
  // CCW: the label's top-left ends up at the page's bottom-left.
  const tl4 = mapPoint(g4, { ...D, orientation: "rotate_ccw" }, 0, 0);
  ok(tl4.x === 0 && tl4.y === 2, "ccw: label top-left → page bottom-left");

  // Nudge is in the LABEL frame: "down" on the label stays "down" after rotation.
  const CW = { ...D, orientation: "rotate_cw" as const };
  const cDown = { ...CW, offsetYIn: 0.05 };
  const gDown = pageGeometry(wide, cDown);
  const a = mapPoint(gDown, cDown, 1, 0.5);
  const b = mapPoint(g1, D, 1, 0.5);
  ok(Math.abs(a.x - (b.x - 0.05)) < 1e-6 && Math.abs(a.y - b.y) < 1e-6, "label-down nudge = page-left on cw");
  ok(gDown.transform.endsWith("translate(0in,0.05in)"), "nudge applied in label frame (last)");
  // Scale about page centre: the centre doesn't move.
  const cS = { ...D, scalePct: 96 };
  const gS = pageGeometry(tall, cS);
  const mid = mapPoint(gS, cS, 2, 3);
  ok(Math.abs(mid.x - 2) < 1e-6 && Math.abs(mid.y - 3) < 1e-6, "scale keeps centre");
  ok(gS.transform.startsWith("translate(0.08in,0.12in) scale(0.96)"), `scale transform (${gS.transform})`);

  // CSS.
  const css = printCss(wide, CW);
  ok(css.includes("@page { size: 1in 2in; margin: 0 !important; }"), "rotated page css is portrait");
  ok(printCss(wide, { ...D, orientation: "straight" }).includes("@page { size: 2in 1in;"), "straight page css");
  ok(css.includes("height:1.99in") && css.includes("overflow:hidden"), "page box a hair short, clipped");
  ok(css.includes(":last-child{break-after:auto"), "no trailing blank page");
  ok(css.includes("transform:translate(1in,0in) rotate(90deg)") && css.includes("transform-origin:0 0"), "art transform in css");
  ok(css.includes(".gw-label-art svg{display:block;width:2in;height:1in}"), "art keeps label size");
  ok(css.includes(`body>*:not(.${PRINT_ROOT_CLASS}){display:none!important}`) && !/[<>]/.test(css.replace(/body>\*/g, "")), "hides chrome, no markup");
  ok(printCss(tall).includes("@page { size: 4in 6in; margin: 0 !important; }") && printCss(tall).includes("transform:none"), "4x6 css");

  // Test label.
  const t = testLabelSvg(wide, D);
  ok(t.startsWith("<svg") && t.includes('width="2in" height="1in"') && t.includes("TOP"), "test label svg");
  ok(t.includes("Auto (recommended) → Straight") && t.includes("2″ × 1″"), "test label states settings");
  ok(testLabelSvg(stockById("dk-1207")!, D).includes("<circle"), "circle test label");
  ok(!testLabelSvg(wide, { ...D, offsetXIn: -0.02 }).includes("<script"), "no script");
  ok(testLabelSvg(wide, { ...D, offsetXIn: -0.02 }).includes("Nudge -0.02″"), "test label shows nudge");

  // OS + steps.
  ok(detectOs("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)") === "mac", "mac");
  ok(detectOs("Mozilla/5.0 (Windows NT 10.0; Win64; x64)") === "windows", "windows");
  ok(detectOs("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)") === "ios" && detectOs("Mozilla/5.0 (Linux; Android 14)") === "android", "ios/android");
  ok(detectOs("Mozilla/5.0 (X11; CrOS x86_64 14541.0.0)") === "chromeos" && detectOs("") === "other", "chromeos/other");
  const P = BROTHER_QL1110NWB;
  const mac = dialogSteps("mac", wide, P, g1);
  ok(mac.some((s) => s.includes("Manage Custom Sizes") && s.includes("width 2 in, height 1 in")), "mac custom size step");
  ok(mac.some((s) => s.includes("leave Portrait")), "turned → portrait advice");
  const win = dialogSteps("windows", wide, P, g2);
  ok(win.some((s) => s.includes("50.8 × 25.4 mm")), "windows mm step");
  ok(win.some((s) => s.includes("exact size")), "straight → leave layout");
  const dk = stockById("dk-2205")!;
  const roll = continuousStock(dk, 1.5);
  ok(dialogSteps("windows", roll, P, pageGeometry(roll, D)).some((s) => s.includes("tick “Cut Every”")), "continuous → Cut Every on");
  ok(dialogSteps("windows", stockById("dk-1209")!, P, pageGeometry(stockById("dk-1209")!, D)).some((s) => s.includes("clear “Cut Every”")), "die-cut → Cut Every off");
  ok(dialogSteps("mac", roll, P, pageGeometry(roll, D)).some((s) => s.includes("Cut at the end of job")), "mac continuous cut");
  ok(paperSizeName(roll) === "GW 62x38.1mm", `paper size name (${paperSizeName(roll)})`);
  const ws = brotherSetupSteps("windows", roll);
  ok(ws.some((s) => s.includes("Continuous Tape Format") && s.includes("Width 62 mm, Length 38.1 mm, Feed 3 mm")), "windows continuous tape format");
  ok(brotherSetupSteps("windows", stockById("dk-1209")!).some((s) => s.includes("62 mm × 29 mm die-cut")), "windows die-cut paper size");
  const ms = brotherSetupSteps("mac", roll);
  ok(ms.some((s) => s.includes("DMG")) && ms.some((s) => s.includes("Manage Custom Sizes") && s.includes("GW 62x38.1mm")), "mac setup steps");
  const tl2 = testLabelSvg(dk, D);
  ok(tl2.includes(`x="${Math.round((0.03 + dk.endIn) * 1000 * 10) / 10}"`) && tl2.includes("300 dpi"), "test label border clears Brother's unprintable edge");
  ok(SYMPTOM_FIXES[0].symptom.includes("across two labels") && SYMPTOM_FIXES[0].fix.includes("Auto"), "D196 symptom first");
  ok(SYMPTOM_FIXES.some((f) => f.symptom.includes("isn't cut")) && !SYMPTOM_FIXES.some((f) => /rollo/i.test(f.fix + f.symptom)), "Brother symptoms, no Rollo");
  // D196: every catalogue size defaults to its own page size, never turned.
  for (const st of [wide, tall, sq, stockById("dk-1207")!]) {
    const g = pageGeometry(st, D);
    ok(g.pageWIn === st.acrossIn && g.pageHIn === st.feedIn && g.transform === "none", `D196 auto straight (${st.id})`);
  }
  ok(SYMPTOM_FIXES.length >= 6 && SYMPTOM_FIXES.some((f) => f.symptom.includes("first blank")), "symptom table");

  return { passed, failed };
}
