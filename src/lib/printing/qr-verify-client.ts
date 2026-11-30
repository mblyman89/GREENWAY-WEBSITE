/**
 * D290: browser scan check for QR Label Studio.
 *
 * Draws the label exactly as the Brother will print it (300 dpi printer dots,
 * same black/white cut-off or halftone as the D289 rasterizer), crops each QR
 * and decodes it with jsQR (a port of the ZXing reader). It then repeats the
 * read under harder conditions (fewer pixels, then a soft blur like a shaky
 * phone camera) so the owner gets a grade, not just a yes/no:
 *   Excellent = reads at full, small and blurred; Good = full + one stress;
 *   Fair = only the clean full-size read; Fail = no read or the wrong text.
 * A pass here is strong evidence, but a real phone test on the printed label
 * is still the final word (ISO/IEC 18004 print quality depends on the media).
 */
import jsQR from "jsqr";
import { buildQrArt } from "@/lib/printing/qr-art-core";
import { DESIGN_DPI, designSize, inkBit, renderDesign, rotatedBounds, type LabelTokens, type QrElement, type QrLabelDesign } from "@/lib/printing/qr-label-core";

export type ScanGrade = "excellent" | "good" | "fair" | "fail";
export type ScanResult = { elId: string; grade: ScanGrade; expected: string; read: string | null; note: string };

function loadSvg(svg: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Couldn't draw the label."));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
}

/** Printer-dot image of the design (design space), as RGBA. */
async function inkImage(d: QrLabelDesign, k: LabelTokens): Promise<{ data: Uint8ClampedArray; w: number; h: number }> {
  const { W, H } = designSize(d);
  const w = Math.max(1, Math.round(W * DESIGN_DPI));
  const h = Math.max(1, Math.round(H * DESIGN_DPI));
  const img = await loadSvg(renderDesign(d, k, { print: true, flat: true }));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("This browser can't draw labels.");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const px = ctx.getImageData(0, 0, w, h).data;
  for (let i = 0, j = 0; i < px.length; i += 4, j++) {
    const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    const v = inkBit(lum, 255, j % w, (j / w) | 0, d.halftone) ? 0 : 255;
    px[i] = px[i + 1] = px[i + 2] = v;
    px[i + 3] = 255;
  }
  return { data: px, w, h };
}

/** "What the Brother sees": the design as real printer dots, as a PNG data URL. */
export async function inkPreviewUrl(d: QrLabelDesign, k: LabelTokens): Promise<string> {
  const ink = await inkImage(d, k);
  const c = document.createElement("canvas");
  c.width = ink.w;
  c.height = ink.h;
  c.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(ink.data), ink.w, ink.h), 0, 0);
  return c.toDataURL("image/png");
}

function crop(src: { data: Uint8ClampedArray; w: number; h: number }, x0: number, y0: number, x1: number, y1: number) {
  const X0 = Math.max(0, Math.floor(x0));
  const Y0 = Math.max(0, Math.floor(y0));
  const X1 = Math.min(src.w, Math.ceil(x1));
  const Y1 = Math.min(src.h, Math.ceil(y1));
  const w = Math.max(1, X1 - X0);
  const h = Math.max(1, Y1 - Y0);
  // A white frame round the crop stands in for the quiet zone the label edge gives.
  const pad = Math.round(Math.max(w, h) * 0.12);
  const W = w + 2 * pad;
  const H = h + 2 * pad;
  const out = new Uint8ClampedArray(W * H * 4).fill(255);
  for (let y = 0; y < h; y++) {
    const s = ((Y0 + y) * src.w + X0) * 4;
    out.set(src.data.subarray(s, s + w * 4), ((y + pad) * W + pad) * 4);
  }
  return { data: out, w: W, h: H };
}

/** Re-draw an RGBA buffer smaller and/or blurred (canvas filter). */
function stress(img: { data: Uint8ClampedArray; w: number; h: number }, scale: number, blurPx: number) {
  const a = document.createElement("canvas");
  a.width = img.w;
  a.height = img.h;
  a.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.w, img.h), 0, 0);
  const w = Math.max(40, Math.round(img.w * scale));
  const h = Math.max(40, Math.round(img.h * scale));
  const b = document.createElement("canvas");
  b.width = w;
  b.height = h;
  const ctx = b.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  if (blurPx > 0) ctx.filter = `blur(${blurPx}px)`;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(a, 0, 0, w, h);
  return { data: ctx.getImageData(0, 0, w, h).data, w, h };
}

function read(img: { data: Uint8ClampedArray; w: number; h: number }): string | null {
  const r = jsQR(img.data, img.w, img.h, { inversionAttempts: "dontInvert" });
  return r ? r.data : null;
}

/** Scan every visible QR on the label (first batch label's tokens). */
export async function scanDesign(d: QrLabelDesign, k: LabelTokens): Promise<ScanResult[]> {
  const qrs = d.elements.filter((e): e is QrElement => e.type === "qr" && !e.hidden);
  if (!qrs.length) return [];
  const ink = await inkImage(d, k);
  const out: ScanResult[] = [];
  for (const q of qrs) {
    const b = buildQrArt(q.art, k);
    if (!b.ok) {
      out.push({ elId: q.id, grade: "fail", expected: "", read: null, note: b.error });
      continue;
    }
    const bb = rotatedBounds({ ...q, h: q.w });
    const c = crop(ink, bb.x0 * DESIGN_DPI, bb.y0 * DESIGN_DPI, bb.x1 * DESIGN_DPI, bb.y1 * DESIGN_DPI);
    const full = read(c);
    if (full === null) {
      out.push({ elId: q.id, grade: "fail", expected: b.payload, read: null, note: "No phone-style reader could find this code. Try a plainer eye style, a smaller logo, bigger shapes or a bigger QR." });
      continue;
    }
    if (full !== b.payload) {
      out.push({ elId: q.id, grade: "fail", expected: b.payload, read: full, note: "It read, but not the right text. Something is covering the code." });
      continue;
    }
    // Stress reads: about a third of the pixels, then blurred like a shaky camera.
    const small = read(stress(c, Math.min(1, 160 / Math.max(80, c.w)) + 0.25, 0)) === b.payload;
    const blur = read(stress(c, 0.7, Math.max(1, (c.w * 0.7) / (b.size + 2 * q.art.quiet) / 3.2))) === b.payload;
    const grade: ScanGrade = small && blur ? "excellent" : small || blur ? "good" : "fair";
    out.push({
      elId: q.id,
      grade,
      expected: b.payload,
      read: full,
      note:
        grade === "excellent"
          ? "Reads cleanly, even small and blurred."
          : grade === "good"
            ? `Reads well${small ? "" : " (struggles when tiny)"}${blur ? "" : " (struggles when blurred)"}.`
            : "Reads, but only when sharp and close. Bigger shapes, a plainer eye or a bigger QR will make it sturdier.",
    });
  }
  return out;
}
