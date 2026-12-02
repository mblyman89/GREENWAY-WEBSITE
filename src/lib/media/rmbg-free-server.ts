/**
 * D301 - Free RMBG 2.0 through BRIA's free Hugging Face Space (server only).
 * See rmbg-free-core.ts for the flow and the licence note.
 *
 * Env (all optional):
 *   HF_TOKEN              a free Hugging Face token - gives a daily free GPU
 *                         allowance (anonymous calls run out after a few)
 *   RMBG_ENGINE           auto (default: free first, paid BRIA API as backup)
 *                         | paid (paid first) | off (never use the free one)
 *   RMBG_FREE_SPACE_URL   your own duplicate of the Space (*.hf.space)
 */
import "server-only";
import { cleanSpaceUrl, fnIndexFromConfig, friendlyFreeError, isSpaceFileUrl, parseQueueMessage, RMBG_FREE_MAX_SIDE, splitSse } from "./rmbg-free-core";

type Fail = { ok: false; error: string; quota?: boolean };

const WAIT_MS = 100_000;
const MAX_RESULT_BYTES = 40 * 1024 * 1024;

export function hfToken(): string {
  return (process.env.HF_TOKEN ?? process.env.HUGGINGFACE_TOKEN ?? process.env.HUGGING_FACE_HUB_TOKEN ?? "").trim();
}

export function freeSpace(): string {
  return cleanSpaceUrl(process.env.RMBG_FREE_SPACE_URL);
}

/** The free engine is on unless RMBG_ENGINE=off. It works without a token (tiny allowance); HF_TOKEN gives a daily one. */
export function isFreeRmbgEnabled(): boolean {
  const v = (process.env.RMBG_ENGINE ?? "").trim().toLowerCase();
  return v !== "off" && v !== "none";
}

function headers(extra: Record<string, string> = {}): Record<string, string> {
  const t = hfToken();
  return { ...(t ? { Authorization: `Bearer ${t}` } : {}), ...extra };
}

let fnCache: { space: string; fn: number; at: number } | null = null;
async function fnIndex(space: string, signal: AbortSignal): Promise<number> {
  if (fnCache && fnCache.space === space && Date.now() - fnCache.at < 3_600_000) return fnCache.fn;
  const res = await fetch(`${space}/config`, { headers: headers(), signal, cache: "no-store" }).catch(() => null);
  const fn = fnIndexFromConfig(res && res.ok ? await res.json().catch(() => null) : null);
  fnCache = { space, fn, at: Date.now() };
  return fn;
}

/**
 * Cut the background out of a picture with the free RMBG 2.0 Space.
 * Returns the see-through PNG bytes (same size as what we sent).
 */
export async function freeRmbgCutout(buf: Buffer): Promise<{ ok: true; buf: Buffer } | Fail> {
  const space = freeSpace();
  const hasToken = hfToken().length > 0;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), WAIT_MS);
  try {
    const sharp = (await import("sharp")).default;
    let png: Buffer;
    try {
      png = await sharp(buf, { limitInputPixels: 16384 * 16384 }).rotate().resize({ width: RMBG_FREE_MAX_SIDE, height: RMBG_FREE_MAX_SIDE, fit: "inside", withoutEnlargement: true }).png().toBuffer();
    } catch {
      return { ok: false, error: "That file is not a picture RMBG 2.0 can read." };
    }

    // 1. Upload the picture to the Space.
    const form = new FormData();
    form.append("files", new Blob([new Uint8Array(png)], { type: "image/png" }), "picture.png");
    const up = await fetch(`${space}/gradio_api/upload`, { method: "POST", body: form, headers: headers(), signal: ctrl.signal, cache: "no-store" });
    if (!up.ok) return { ok: false, ...friendlyFreeError(`${up.status} ${await up.text().catch(() => "")}`, hasToken) };
    const paths = (await up.json().catch(() => null)) as unknown;
    const path = Array.isArray(paths) && typeof paths[0] === "string" ? paths[0] : null;
    if (!path) return { ok: false, error: "The free RMBG 2.0 Space did not accept the upload." };

    // 2. Join the queue.
    const fn = await fnIndex(space, ctrl.signal);
    const session = Math.random().toString(36).slice(2, 13);
    const join = await fetch(`${space}/gradio_api/queue/join`, {
      method: "POST",
      headers: headers({ "Content-Type": "application/json" }),
      body: JSON.stringify({ data: [{ path, meta: { _type: "gradio.FileData" }, orig_name: "picture.png", mime_type: "image/png" }], event_data: null, fn_index: fn, trigger_id: null, session_hash: session }),
      signal: ctrl.signal,
      cache: "no-store",
    });
    const joined = (await join.json().catch(() => null)) as { event_id?: unknown; detail?: unknown; error?: unknown } | null;
    const eventId = joined && typeof joined.event_id === "string" ? joined.event_id : "";
    if (!join.ok || !eventId) return { ok: false, ...friendlyFreeError(`${join.status} ${String(joined?.detail ?? joined?.error ?? "")}`, hasToken) };

    // 3. Listen for the result.
    const stream = await fetch(`${space}/gradio_api/queue/data?session_hash=${session}`, { headers: headers({ Accept: "text/event-stream" }), signal: ctrl.signal, cache: "no-store" });
    if (!stream.ok || !stream.body) return { ok: false, ...friendlyFreeError(`${stream.status}`, hasToken) };
    const reader = stream.body.getReader();
    const dec = new TextDecoder();
    let text = "";
    let fileUrl: string | null = null;
    outer: for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      text += dec.decode(value, { stream: true });
      const { messages, rest } = splitSse(text);
      text = rest;
      for (const m of messages) {
        const ev = parseQueueMessage(m, eventId, space, hasToken);
        if (!ev || ev.state === "pending") continue;
        if (ev.state === "failed") {
          await reader.cancel().catch(() => {});
          return { ok: false, error: ev.error, quota: ev.quota };
        }
        fileUrl = ev.fileUrl;
        break outer;
      }
    }
    await reader.cancel().catch(() => {});
    if (!fileUrl || !isSpaceFileUrl(fileUrl, space)) return { ok: false, error: "Free RMBG 2.0 stopped before sending the picture back - try again." };

    // 4. Download the see-through PNG (only from the Space's own host).
    const res = await fetch(fileUrl, { headers: headers(), signal: ctrl.signal, cache: "no-store", redirect: "error" });
    if (!res.ok) return { ok: false, error: `Free RMBG 2.0 finished, but the result could not be downloaded (HTTP ${res.status}).` };
    const out = Buffer.from(await res.arrayBuffer());
    if (out.length > MAX_RESULT_BYTES || out.length < 64) return { ok: false, error: "Free RMBG 2.0 sent back an unexpected file." };
    return { ok: true, buf: out };
  } catch (e) {
    return { ok: false, error: e instanceof Error && e.name === "AbortError" ? "The free RMBG 2.0 queue is busy (took over 100 s) - try again in a moment." : "The free RMBG 2.0 Space could not be reached." };
  } finally {
    clearTimeout(timer);
  }
}
