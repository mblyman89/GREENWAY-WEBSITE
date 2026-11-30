/**
 * D290: logo / picture upload for QR Label Studio. Everything becomes a
 * data: URL so it prints offline, inside the canvas raster, with no CORS.
 * Raster pictures are downscaled (a 2.4" label at 300 dpi never needs more
 * than ~720 px) so saved designs stay small. "Remove white background" turns
 * near-white pixels transparent, which is what lets a logo sit BEHIND a QR or
 * in the middle of it without a white box.
 */
import { LOGO_MAX_CHARS } from "@/lib/printing/qr-art-core";

export type ImageOpts = { maxPx?: number; knockOutWhite?: boolean; blackAndWhite?: boolean };

function readFile(f: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("Couldn't read that file."));
    r.readAsDataURL(f);
  });
}

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error("That file isn't a picture this browser can open."));
    i.src = src;
  });
}

export async function fileToLabelImage(f: File, o: ImageOpts = {}): Promise<string> {
  if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(f.type)) throw new Error("Use a PNG, JPG, WebP or SVG picture.");
  if (f.size > 15 * 1024 * 1024) throw new Error("That picture is over 15 MB. Use a smaller file.");
  const raw = await readFile(f);
  // Vector logos stay vector (sharpest print) unless they need pixel work.
  if (f.type === "image/svg+xml" && !o.knockOutWhite && !o.blackAndWhite) {
    if (raw.length > LOGO_MAX_CHARS) throw new Error("That SVG is too big. Simplify it or use a PNG.");
    return raw;
  }
  const img = await loadImg(raw);
  let max = o.maxPx ?? 720;
  for (let attempt = 0; attempt < 4; attempt++) {
    const k = Math.min(1, max / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const w = Math.max(1, Math.round((img.naturalWidth || max) * k));
    const h = Math.max(1, Math.round((img.naturalHeight || max) * k));
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("This browser can't edit pictures.");
    ctx.drawImage(img, 0, 0, w, h);
    if (o.knockOutWhite || o.blackAndWhite) {
      const d = ctx.getImageData(0, 0, w, h);
      const p = d.data;
      for (let i = 0; i < p.length; i += 4) {
        const lum = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];
        if (o.knockOutWhite) {
          // Soft edge: 235+ fully clear, 200-235 fades, so anti-aliased edges stay smooth.
          if (lum >= 235) p[i + 3] = 0;
          else if (lum > 200) p[i + 3] = Math.round(p[i + 3] * ((235 - lum) / 35));
        }
        if (o.blackAndWhite && p[i + 3] > 0) {
          const v = lum < 140 ? 0 : 255;
          p[i] = p[i + 1] = p[i + 2] = v;
          if (v === 255 && o.knockOutWhite) p[i + 3] = 0;
        }
      }
      ctx.putImageData(d, 0, 0);
    }
    const out = c.toDataURL("image/png");
    if (out.length <= LOGO_MAX_CHARS) return out;
    max = Math.round(max * 0.7);
  }
  throw new Error("That picture is too detailed to store. Try a simpler logo.");
}

export function downloadBlob(name: string, blob: Blob) {
  const a = document.createElement("a");
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** SVG string -> PNG (transparent unless `white`), at `pxW` x `pxH`. */
export async function svgToPng(svg: string, pxW: number, pxH: number, white = false): Promise<Blob> {
  const img = await loadImg(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(pxW));
  c.height = Math.max(1, Math.round(pxH));
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("This browser can't draw pictures.");
  if (white) {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
  }
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't make the PNG."))), "image/png"));
}

export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "qr-label";
