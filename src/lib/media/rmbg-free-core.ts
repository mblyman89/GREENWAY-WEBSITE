/**
 * D301 - Free RMBG 2.0 (PURE: no network).
 *
 * The owner chose the free, open RMBG-2.0 model (CC BY-NC 4.0 - BRIA's
 * licence is for non-commercial use; the owner has accepted that risk).
 * We run it through BRIA's own free Hugging Face Space
 * (huggingface.co/spaces/briaai/BRIA-RMBG-2.0), which runs the real
 * RMBG-2.0 weights on a free ZeroGPU and hands back a see-through PNG.
 *
 * Flow (Gradio 5 queue API, server side in rmbg-free-server.ts):
 *   1. POST  {space}/gradio_api/upload          (multipart "files")  -> ["/tmp/gradio/<hash>/in.png"]
 *   2. POST  {space}/gradio_api/queue/join      {data:[FileData], fn_index, session_hash}
 *   3. GET   {space}/gradio_api/queue/data?session_hash=...   (server-sent events)
 *      ... "process_completed" -> output.data = [[before, after], {url: ".../no_bg_image.png"}]
 *   4. GET   the no_bg_image.png (only from the Space's own host)
 *
 * Quota: anonymous callers get very few free GPU runs a day. A free
 * Hugging Face account token (HF_TOKEN) gives a daily allowance; HF PRO
 * gives more. Without quota we fall back to the paid BRIA API (if set)
 * or to the old key-out / FLUX path.
 */

export const RMBG_FREE_SPACE = "https://briaai-bria-rmbg-2-0.hf.space";
/** The Space's "image" endpoint (fn_index from /config; this is the fallback). */
export const RMBG_FREE_FN_INDEX = 1;
/** Ledger model id - priced at $0 (basis "free") in ai-cost-core. */
export const RMBG_FREE_MODEL = "rmbg-2.0-free";
/** The Space accepts big pictures, but smaller uploads queue faster. */
export const RMBG_FREE_MAX_SIDE = 2048;

export type RmbgEngine = "free" | "paid";
export type RmbgStatus = { free: boolean; paid: boolean; hfToken: boolean; order: RmbgEngine[] };

export type FreeEvent =
  | { state: "pending"; rank: number | null; eta: number | null }
  | { state: "done"; fileUrl: string }
  | { state: "failed"; error: string; quota: boolean };

/** A Space URL we are willing to call (override via RMBG_FREE_SPACE_URL for a duplicated Space). */
export function cleanSpaceUrl(raw: unknown): string {
  const s = String(raw ?? "").trim().replace(/\/+$/, "");
  if (!s) return RMBG_FREE_SPACE;
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return RMBG_FREE_SPACE;
  }
  if (u.protocol !== "https:" || u.username || u.password || !u.hostname.toLowerCase().endsWith(".hf.space")) return RMBG_FREE_SPACE;
  return `https://${u.hostname.toLowerCase()}`;
}

/** Only download results from the Space we called (no open redirects / SSRF). */
export function isSpaceFileUrl(url: unknown, space: string): boolean {
  let u: URL;
  let s: URL;
  try {
    u = new URL(String(url ?? ""));
    s = new URL(space);
  } catch {
    return false;
  }
  return u.protocol === "https:" && !u.username && !u.password && u.hostname.toLowerCase() === s.hostname.toLowerCase() && u.pathname.includes("/file=");
}

/** Friendly words for the owner, from whatever the Space said. */
export function friendlyFreeError(raw: unknown, hasToken: boolean): { error: string; quota: boolean } {
  const msg = String(raw ?? "").replace(/\s+/g, " ").trim();
  const quota = /quota|runs limit|exceeded|too many requests|429/i.test(msg);
  if (quota) {
    return {
      quota: true,
      error: hasToken
        ? "The free RMBG 2.0 daily GPU allowance on this Hugging Face account is used up - try again later (it refills daily), or use HF PRO for more."
        : "The free RMBG 2.0 GPU allowance is used up. Add a free Hugging Face token as HF_TOKEN on the deployment for a daily allowance (huggingface.co/settings/tokens).",
    };
  }
  if (/sleep|paused|building|starting|503|502/i.test(msg)) return { quota: false, error: "The free RMBG 2.0 Space is waking up - try again in a minute." };
  return { quota: false, error: `Free RMBG 2.0 did not finish${msg ? ` (${msg.slice(0, 140)})` : ""}.` };
}

/** Pull the finished cut-out URL out of the Space's output data. */
export function pickNoBgUrl(data: unknown, space: string): string | null {
  const arr = Array.isArray(data) ? data : [];
  const cands: unknown[] = [];
  // data[1] is the downloadable PNG; data[0] is [before, after] (webp previews).
  cands.push(arr[1]);
  if (Array.isArray(arr[0])) cands.push(arr[0][1]);
  for (const c of cands) {
    const url = c && typeof c === "object" ? (c as { url?: unknown }).url : typeof c === "string" ? c : null;
    if (typeof url === "string" && isSpaceFileUrl(url, space)) return url;
    const path = c && typeof c === "object" ? (c as { path?: unknown }).path : null;
    if (typeof path === "string" && path.startsWith("/tmp/")) return `${space}/gradio_api/file=${path}`;
  }
  return null;
}

/**
 * Read one queue/data server-sent-events message for our event (or any, when
 * eventId is empty). PURE. Returns null for heartbeats and other events.
 */
export function parseQueueMessage(json: unknown, eventId: string, space: string, hasToken: boolean): FreeEvent | null {
  if (!json || typeof json !== "object") return null;
  const m = json as { msg?: unknown; event_id?: unknown; rank?: unknown; rank_eta?: unknown; output?: unknown; success?: unknown; title?: unknown };
  if (eventId && m.event_id && m.event_id !== eventId) return null;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  switch (m.msg) {
    case "estimation":
    case "process_starts":
    case "progress":
      return { state: "pending", rank: num(m.rank), eta: num(m.rank_eta) };
    case "process_completed": {
      const out = (m.output && typeof m.output === "object" ? m.output : {}) as { data?: unknown; error?: unknown };
      if (m.success === false || out.error) return { state: "failed", ...friendlyFreeError(out.error ?? m.title ?? "error", hasToken) };
      const url = pickNoBgUrl(out.data, space);
      return url ? { state: "done", fileUrl: url } : { state: "failed", error: "Free RMBG 2.0 finished but sent no picture back.", quota: false };
    }
    case "queue_full":
      return { state: "failed", ...friendlyFreeError("too many requests", hasToken) };
    case "unexpected_error":
    case "close_stream":
      return m.msg === "close_stream" ? null : { state: "failed", ...friendlyFreeError((m as { message?: unknown }).message ?? "unexpected error", hasToken) };
    default:
      return null;
  }
}

/** Split an SSE text chunk into JSON payloads of its `data:` lines. Returns leftover partial text. PURE. */
export function splitSse(buffer: string): { messages: unknown[]; rest: string } {
  const parts = buffer.split(/\r?\n\r?\n/);
  const rest = parts.pop() ?? "";
  const messages: unknown[] = [];
  for (const block of parts) {
    const data = block
      .split(/\r?\n/)
      .filter((l) => l.startsWith("data:"))
      .map((l) => l.slice(5).trimStart())
      .join("\n");
    if (!data) continue;
    try {
      messages.push(JSON.parse(data));
    } catch {
      /* not JSON - ignore */
    }
  }
  return { messages, rest };
}

/** The "image" endpoint's fn_index from the Space /config (falls back to 1). PURE. */
export function fnIndexFromConfig(config: unknown, apiName = "image"): number {
  const deps = config && typeof config === "object" ? (config as { dependencies?: unknown }).dependencies : null;
  if (Array.isArray(deps)) {
    for (let i = 0; i < deps.length; i++) {
      const d = deps[i] as { api_name?: unknown; id?: unknown } | null;
      if (d && d.api_name === apiName) return typeof d.id === "number" ? d.id : i;
    }
  }
  return RMBG_FREE_FN_INDEX;
}

/** The engine choice: RMBG_ENGINE=free|paid|auto (default auto = free first). PURE. */
export function engineOrder(env: unknown, choice: unknown, paidReady: boolean): Array<"free" | "paid"> {
  const want = choice === "free" || choice === "paid" ? choice : String(env ?? "").trim().toLowerCase();
  if (want === "off" || want === "none") return paidReady ? ["paid"] : [];
  if (want === "paid" || want === "bria") return paidReady ? ["paid", "free"] : ["free"];
  return paidReady ? ["free", "paid"] : ["free"];
}

export function __runRmbgFreeCoreTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (c: boolean, n: string) => {
    if (c) passed += 1;
    else {
      failed += 1;
      console.error(`  FAIL rmbg-free-core: ${n}`);
    }
  };
  const S = RMBG_FREE_SPACE;
  const done = {
    msg: "process_completed",
    event_id: "e1",
    success: true,
    output: { data: [[{ url: `${S}/gradio_api/file=/tmp/gradio/a/b.webp` }, { url: `${S}/gradio_api/file=/tmp/gradio/a/c.webp` }], { path: "/tmp/gradio/x/no_bg_image.png", url: `${S}/gradio_api/file=/tmp/gradio/x/no_bg_image.png` }] },
  };

  ok(cleanSpaceUrl("") === S && cleanSpaceUrl("http://x.hf.space") === S && cleanSpaceUrl("https://evil.com") === S, "space url falls back to BRIA's Space");
  ok(cleanSpaceUrl("https://Me-RMBG.hf.space/") === "https://me-rmbg.hf.space", "a duplicated Space is allowed");
  ok(isSpaceFileUrl(`${S}/gradio_api/file=/tmp/x.png`, S) && !isSpaceFileUrl("https://evil.com/gradio_api/file=/tmp/x.png", S) && !isSpaceFileUrl(`${S}/other`, S), "results only from the Space host");
  const d = parseQueueMessage(done, "e1", S, false);
  ok(d?.state === "done" && d.fileUrl.endsWith("no_bg_image.png"), "completed -> the no_bg PNG");
  ok(parseQueueMessage({ ...done, event_id: "other" }, "e1", S, false) === null, "other events ignored");
  ok(parseQueueMessage({ msg: "heartbeat", event_id: null }, "e1", S, false) === null, "heartbeats ignored");
  const p = parseQueueMessage({ msg: "estimation", event_id: "e1", rank: 2, rank_eta: 4.2 }, "e1", S, false);
  ok(p?.state === "pending" && p.rank === 2 && p.eta === 4.2, "queue position read");
  const q = parseQueueMessage({ msg: "process_completed", event_id: "e1", success: false, output: { error: "You have exceeded your ZeroGPU runs limit." } }, "e1", S, false);
  ok(q?.state === "failed" && q.quota && q.error.includes("HF_TOKEN"), "quota -> add HF_TOKEN");
  const q2 = parseQueueMessage({ msg: "process_completed", event_id: "e1", success: false, output: { error: "ZeroGPU quota exceeded" } }, "e1", S, true);
  ok(q2?.state === "failed" && q2.quota && q2.error.includes("refills daily"), "quota with token -> try later");
  ok(parseQueueMessage({ msg: "process_completed", event_id: "e1", success: true, output: { data: [null, { url: "https://evil.com/gradio_api/file=/tmp/x.png" }] } }, "e1", S, false)?.state === "failed", "foreign result host refused");
  ok(pickNoBgUrl([null, { path: "/tmp/gradio/z/no_bg_image.png" }], S) === `${S}/gradio_api/file=/tmp/gradio/z/no_bg_image.png`, "path-only result rebuilt on the Space host");
  const sp = splitSse('data: {"msg":"estimation","rank":0}\n\ndata: {"msg":"heartbeat"}\n\ndata: {"msg":"proc');
  ok(sp.messages.length === 2 && sp.rest === 'data: {"msg":"proc', "SSE split keeps the partial tail");
  ok(splitSse("event: error\ndata: null\n\n").messages[0] === null && splitSse("data: nope\n\n").messages.length === 0, "SSE non-JSON skipped");
  ok(fnIndexFromConfig({ dependencies: [{ api_name: "load_example", id: 0 }, { api_name: "image", id: 1 }, { api_name: "text", id: 3 }] }) === 1 && fnIndexFromConfig(null) === 1 && fnIndexFromConfig({ dependencies: [{ api_name: "text", id: 3 }] }, "text") === 3, "fn_index from config");
  ok(engineOrder("", null, false).join() === "free" && engineOrder("", null, true).join() === "free,paid", "default: free first");
  ok(engineOrder("paid", null, true).join() === "paid,free" && engineOrder("", "paid", true).join() === "paid,free", "paid first when chosen");
  ok(engineOrder("off", null, true).join() === "paid" && engineOrder("off", null, false).length === 0, "RMBG_ENGINE=off disables free");
  ok(friendlyFreeError("Space is sleeping", false).error.includes("waking up"), "sleeping Space message");
  return { passed, failed };
}
