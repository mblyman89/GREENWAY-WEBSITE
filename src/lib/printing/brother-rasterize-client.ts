/**
 * D289 — browser side of direct printing: draw a label SVG (the exact
 * artwork the preview shows) at the Brother's own 300 dpi dot grid, crop to
 * the printable area, threshold to black/white and encode as Brother raster
 * lines. The server re-checks every byte (checkRasterLines) before queueing.
 */
import {
  encodeRasterLines,
  toBase64,
  type BrotherMedia,
  type RasterGeometry,
} from "@/lib/printing/brother-raster-core";
import { inkBit } from "@/lib/printing/qr-label-core";

function loadSvg(svg: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Couldn't draw the label."));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
}

/** One label SVG → base64 Brother raster lines for its printable area. */
export async function rasterizeLabelSvg(svg: string, media: BrotherMedia, g: RasterGeometry, halftone = false): Promise<string> {
  const img = await loadSvg(svg);
  const fullW = g.fullWidthDots;
  const fullH = g.fullLengthDots * g.yScale;
  const canvas = document.createElement("canvas");
  canvas.width = g.widthDots;
  canvas.height = g.lines;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("This browser can't draw labels.");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = false;
  // Whole label drawn at full size, shifted so only the printable area lands on the canvas.
  ctx.drawImage(img, -g.offsetXDots, -g.offsetYDots * g.yScale, fullW, fullH);
  const px = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const bits = new Uint8Array(canvas.width * canvas.height);
  const W = canvas.width;
  for (let i = 0, j = 0; j < bits.length; i += 4, j++) {
    const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    bits[j] = inkBit(lum, px[i + 3], j % W, (j / W) | 0, halftone) ? 1 : 0;
  }
  // Brother 2.3.4 minimum length: pad lines at the end are left blank.
  if (g.padLines > 0) bits.fill(0, (canvas.height - g.padLines) * canvas.width);
  return toBase64(encodeRasterLines({ width: canvas.width, height: canvas.height, data: bits }, media));
}
