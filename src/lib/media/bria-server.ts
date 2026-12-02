/**
 * D300 - BRIA background studio, server side.
 *
 * One function (runBria) serves every Remove background in the back office:
 * load the picture, send it to BRIA (RMBG 2.0 / 3.0 / guided / product /
 * shadow / packshot / new background / blur / crop / remove subject), wait
 * for the job, then optionally harden the edges or trim the see-through
 * border on our server, and save the result as a NEW Media file (the
 * original is kept). Every call goes through the monthly AI budget and the
 * AI usage ledger (priced per image in ai-cost-core).
 */
import "server-only";
import { logAiUsage } from "@/lib/ai/usage";
import { getBudgetStatus } from "@/lib/ai/router";
import { fetchCapped } from "@/lib/cms/newsletter-canvas-server";
import { isProbeableUrl } from "@/lib/cms/newsletter-canvas-core";
import { publicUrlForKey, uploadMedia } from "@/lib/media/store";
import { engineOrder, RMBG_FREE_MODEL, type RmbgEngine, type RmbgStatus } from "./rmbg-free-core";
import { freeRmbgCutout, hfToken, isFreeRmbgEnabled } from "./rmbg-free-server";
import { BRIA_MAX_SIDE, briaRequest, briaTitle, briaTool, cleanOpts, hardenAlpha, isBriaStatusUrl, parseBria, type BriaOpts, type BriaTool } from "./bria-core";

type Fail = { ok: false; error: string };
export type BriaOut = { ok: true; url: string; mediaId: string; note: string; transparent: boolean; tool: BriaTool } | Fail;

const WAIT_MS = 110_000;
const POLL_MS = 1_500;
const CALL_TIMEOUT_MS = 90_000;

function token(): string {
  return (process.env.BRIA_API_TOKEN ?? process.env.BRIA_API_KEY ?? "").trim();
}

/** BRIA's PAID API is connected when the API token is set on the deployment. */
export function isBriaPaidConfigured(): boolean {
  return token().length > 8;
}

/**
 * D301: RMBG 2.0 cut-outs are available - the free Space (default on) or
 * the paid API. Every "Remove background" checks this one.
 */
export function isBriaConfigured(): boolean {
  return isFreeRmbgEnabled() || isBriaPaidConfigured();
}

export type { RmbgEngine, RmbgStatus };

export function rmbgStatus(): RmbgStatus {
  const paid = isBriaPaidConfigured();
  return { free: isFreeRmbgEnabled(), paid, hfToken: hfToken().length > 0, order: engineOrder(process.env.RMBG_ENGINE, null, paid) };
}

/** The free Space only does the plain RMBG 2.0 cut-out (no guided / RMBG 3.0 / product tools). */
function freeCanDo(tool: BriaTool, o: BriaOpts): boolean {
  return tool === "cutout" && !o.keep && o.model !== "RMBG3";
}

/** Free RMBG 2.0 result on the ORIGINAL picture: its soft mask, scaled up to the full size. */
async function freeOnOriginal(orig: Buffer, cut: Buffer): Promise<Buffer> {
  const sharp = (await import("sharp")).default;
  const base = sharp(orig, { limitInputPixels: 16384 * 16384 }).rotate().resize({ width: BRIA_MAX_SIDE, height: BRIA_MAX_SIDE, fit: "inside", withoutEnlargement: true });
  const { data, info } = await base.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const cm = await sharp(cut).metadata();
  if (cm.width === info.width && cm.height === info.height) return cut;
  const mask = await sharp(cut).ensureAlpha().extractChannel(3).resize(info.width, info.height, { fit: "fill", kernel: "lanczos3" }).raw().toBuffer();
  for (let i = 0, j = 3; i < mask.length; i++, j += 4) data[j] = Math.min(data[j], mask[i]);
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
}

async function call(url: string, init: { method: "GET" | "POST"; body?: unknown }): Promise<{ status: number; json: unknown }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), CALL_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: init.method,
      headers: { api_token: token(), "Content-Type": "application/json", Accept: "application/json" },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: ctrl.signal,
      cache: "no-store",
    });
    return { status: res.status, json: await res.json().catch(() => null) };
  } catch (e) {
    return { status: 0, json: { message: e instanceof Error && e.name === "AbortError" ? "timed out" : "network error" } };
  } finally {
    clearTimeout(timer);
  }
}

/** Submit, then poll BRIA's status URL until the picture is ready. */
async function runJob(url: string, body: Record<string, unknown>): Promise<{ ok: true; imageUrl: string } | Fail> {
  let r = await call(url, { method: "POST", body });
  let p = parseBria(r.status, r.json);
  const until = Date.now() + WAIT_MS;
  while (p.state === "pending") {
    if (!isBriaStatusUrl(p.statusUrl)) return { ok: false, error: "BRIA returned an unexpected status link." };
    if (Date.now() > until) return { ok: false, error: "BRIA is taking too long - try again (RMBG 2.0 is the fastest)." };
    await new Promise((res) => setTimeout(res, POLL_MS));
    r = await call(p.statusUrl, { method: "GET" });
    p = parseBria(r.status, r.json);
  }
  return p.state === "done" ? { ok: true, imageUrl: p.imageUrl } : { ok: false, error: p.error };
}

/** The picture as BRIA wants it: PNG (keeps alpha), long side <= 4096, base64. */
async function prepare(buf: Buffer): Promise<string> {
  const sharp = (await import("sharp")).default;
  return (await sharp(buf, { limitInputPixels: 16384 * 16384 }).rotate().resize({ width: BRIA_MAX_SIDE, height: BRIA_MAX_SIDE, fit: "inside", withoutEnlargement: true }).png().toBuffer()).toString("base64");
}

/** Our finishing touches on a cut-out: hard edges and / or trim the empty border. */
async function finish(buf: Buffer, o: BriaOpts, transparent: boolean): Promise<{ buf: Buffer; mime: string }> {
  const sharp = (await import("sharp")).default;
  const meta = await sharp(buf).metadata();
  const alpha = transparent || Boolean(meta.hasAlpha);
  if (!alpha) return { buf, mime: meta.format === "png" ? "image/png" : meta.format === "webp" ? "image/webp" : "image/jpeg" };
  let out = buf;
  if (o.hardEdge && o.hardEdge > 0) {
    const { data, info } = await sharp(out).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    hardenAlpha(data, o.hardEdge);
    out = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
  }
  if (o.trim) {
    out = await sharp(out).trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 1 }).png().toBuffer().catch(() => out);
  }
  if (out === buf) out = await sharp(buf).png({ compressionLevel: 9 }).toBuffer();
  return { buf: out, mime: "image/png" };
}

/**
 * Run one BRIA tool on a public picture and save the result to Media.
 * `feature` is the usage-ledger name (e.g. "merch.art.bria.cutout").
 */
export async function runBria(p: {
  tool: BriaTool;
  url: string;
  opts?: unknown;
  title?: string;
  feature: string;
  usageType: string;
  tags: string[];
  entityType: string;
  entityId: string;
  actorId: string | null;
  actorEmail: string | null;
  /** D301: which engine to try first (default: RMBG_ENGINE, free first). */
  engine?: RmbgEngine | null;
}): Promise<BriaOut> {
  const def = briaTool(p.tool);
  const opts = cleanOpts(def.key, p.opts);
  if (!isBriaPaidConfigured() && !(isFreeRmbgEnabled() && freeCanDo(def.key, opts))) return { ok: false, error: freeCanDo(def.key, opts) ? "RMBG 2.0 is switched off (RMBG_ENGINE=off) and BRIA's paid API is not connected." : "This BRIA tool needs BRIA's paid API (add BRIA_API_TOKEN on the deployment). The free RMBG 2.0 does the plain Remove background." };
  const src = String(p.url ?? "").slice(0, 2000);
  if (!isProbeableUrl(src)) return { ok: false, error: "Pick a picture with a public link first (upload it to Media)." };
  const got = await fetchCapped(src);
  if (!got.buf) return { ok: false, error: `The picture could not be loaded (${got.error ?? "error"}).` };
  const r = await briaOnBuffer({ ...p, buf: got.buf, opts, engine: p.engine ?? null });
  if (!r.ok) return r;
  const fin = r;
  const ext = fin.mime === "image/png" ? "png" : fin.mime === "image/webp" ? "webp" : "jpg";
  const asset = await uploadMedia({
    buffer: fin.buf,
    filename: `bria-${def.key}-${Date.now().toString(36)}.${ext}`,
    mimeType: fin.mime,
    usageType: p.usageType,
    tags: Array.from(new Set([...p.tags, "bria", `bria-${def.key}`])),
    title: briaTitle(def.key, p.title ?? "Picture").slice(0, 120),
    altText: "",
    uploadedBy: p.actorId,
    status: "published",
    optimize: false,
  });
  const url = publicUrlForKey(asset.storage_key) ?? asset.public_url;
  if (!url) return { ok: false, error: "Saved, but the picture has no public link." };
  const extra = [opts.hardEdge ? "hard edges" : "", opts.trim ? "trimmed" : ""].filter(Boolean).join(", ");
  return { ok: true, url, mediaId: asset.id, note: `${r.note}${extra ? ` (${extra})` : ""}.`, transparent: def.transparent && fin.mime === "image/png", tool: def.key };
}

/**
 * BRIA on bytes already in memory (budget + usage ledger included). Used by
 * runBria and by the AI picture paths that cut out a freshly drawn picture.
 */
export async function briaOnBuffer(p: {
  tool: BriaTool;
  buf: Buffer;
  opts?: unknown;
  feature: string;
  entityType: string;
  entityId: string;
  actorId: string | null;
  actorEmail: string | null;
  engine?: RmbgEngine | null;
}): Promise<{ ok: true; buf: Buffer; mime: string; note: string } | Fail> {
  const def = briaTool(p.tool);
  const opts = cleanOpts(def.key, p.opts);
  const paid = isBriaPaidConfigured();
  // D301: the free RMBG 2.0 (BRIA's free Hugging Face Space) goes first for a plain cut-out.
  const order = engineOrder(process.env.RMBG_ENGINE, p.engine ?? null, paid).filter((e) => e === "paid" || (isFreeRmbgEnabled() && freeCanDo(def.key, opts)));
  if (!order.length) return { ok: false, error: paid ? "RMBG 2.0 is switched off." : "This BRIA tool needs BRIA's paid API (add BRIA_API_TOKEN on the deployment). The free RMBG 2.0 does the plain Remove background." };
  let freeErr: string | null = null;
  for (const eng of order) {
    if (eng === "free") {
      const f = await freeRmbgCutout(p.buf);
      await logAiUsage({ feature: `${p.feature}.free`, entityType: p.entityType, entityId: p.entityId, actorId: p.actorId, actorEmail: p.actorEmail, model: RMBG_FREE_MODEL, ok: f.ok, estimated: true, errorNote: f.ok ? null : f.error.slice(0, 200) });
      if (f.ok) {
        try {
          const full = await freeOnOriginal(p.buf, f.buf).catch(() => f.buf);
          const fin = await finish(full, opts, true);
          return { ok: true, buf: fin.buf, mime: fin.mime, note: "Background removed with RMBG 2.0 (free, on Hugging Face)" };
        } catch {
          freeErr = "Free RMBG 2.0 returned a picture we could not read.";
          continue;
        }
      }
      freeErr = f.error;
      continue;
    }
    const r = await paidOnBuffer(p, def.key, opts);
    if (r.ok || !freeErr) return r;
    return { ok: false, error: `${freeErr} Paid BRIA also failed: ${r.error}` };
  }
  return { ok: false, error: freeErr ?? "RMBG 2.0 did not finish." };
}

async function paidOnBuffer(p: { buf: Buffer; feature: string; entityType: string; entityId: string; actorId: string | null; actorEmail: string | null }, tool: BriaTool, opts: BriaOpts): Promise<{ ok: true; buf: Buffer; mime: string; note: string } | Fail> {
  const def = briaTool(tool);
  const budget = await getBudgetStatus().catch(() => null);
  if (budget?.blocked) return { ok: false, error: budget.reason ?? "The monthly AI budget is used up." };
  let b64: string;
  try {
    b64 = await prepare(p.buf);
  } catch {
    return { ok: false, error: "That file is not a picture BRIA can read." };
  }
  const req = briaRequest(def.key, b64, opts);
  if ("error" in req) return { ok: false, error: req.error };
  const job = await runJob(req.url, req.body);
  await logAiUsage({ feature: p.feature, entityType: p.entityType, entityId: p.entityId, actorId: p.actorId, actorEmail: p.actorEmail, model: req.model, ok: job.ok, estimated: true, errorNote: job.ok ? null : job.error.slice(0, 200) });
  if (!job.ok) return job;
  const res = await fetchCapped(job.imageUrl);
  if (!res.buf) return { ok: false, error: `BRIA finished, but the result could not be downloaded (${res.error ?? "error"}).` };
  try {
    const fin = await finish(res.buf, opts, def.transparent);
    return { ok: true, buf: fin.buf, mime: fin.mime, note: req.note };
  } catch {
    return { ok: false, error: "BRIA returned a picture we could not read." };
  }
}

/** A plain RMBG 2.0 cut-out of bytes, or null when BRIA is off / fails (callers fall back). */
export async function briaCutoutOrNull(buf: Buffer, ctx: { feature: string; entityType: string; entityId: string; actorId: string | null; actorEmail: string | null }): Promise<Buffer | null> {
  if (!isBriaConfigured()) return null;
  const r = await briaOnBuffer({ ...ctx, tool: "cutout", buf, opts: {} }).catch(() => null);
  return r && r.ok && r.mime === "image/png" ? r.buf : null;
}
