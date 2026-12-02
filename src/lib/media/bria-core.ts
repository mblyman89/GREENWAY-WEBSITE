/**
 * D300 - BRIA background studio (PURE: no network, no sharp).
 *
 * BRIA's hosted API runs RMBG 2.0 (and RMBG 3.0) - the open RMBG-2.0 weights
 * are non-commercial (CC BY-NC 4.0), but the paid API's results are cleared
 * for commercial use, so the back office calls the API with BRIA_API_TOKEN.
 *
 * Every background tool BRIA has is described here once, and the server
 * (bria-server.ts) turns a tool + options into the exact request body:
 *   cutout     - Remove background (RMBG 2.0 default, RMBG 3.0 "finest
 *                edges", "keep only ..." guided prompt, keep soft see-through
 *                edges or harden them, trim to the subject)
 *   product    - Product cut-out (tuned for packaging / products)
 *   replace    - New background from words
 *   blur       - Blur the background (portrait look)
 *   erase-fg   - Remove the subject, keep the scene
 *   crop       - Crop tight around the subject (+ padding)
 *   packshot   - Studio packshot on a flat colour
 *   shadow     - Cut-out with a natural drop or float shadow
 */

export const BRIA_V2 = "https://engine.prod.bria-api.com/v2";
export const BRIA_V1 = "https://engine.prod.bria-api.com/v1";

export type BriaTool = "cutout" | "product" | "replace" | "blur" | "erase-fg" | "crop" | "packshot" | "shadow";
export type BriaModel = "RMBG2" | "RMBG3";

export type BriaToolDef = {
  key: BriaTool;
  label: string;
  help: string;
  /** The result keeps a see-through background. */
  transparent: boolean;
  /** Ledger model id (priced in ai-cost-core FLAT_PRICES). */
  model: string;
};

export const BRIA_TOOLS: readonly BriaToolDef[] = [
  { key: "cutout", label: "✂ Remove background", help: "BRIA RMBG 2.0 cuts the subject out with soft, natural edges (hair, smoke, glass). Finest edges uses RMBG 3.0.", transparent: true, model: "bria-rmbg-2.0" },
  { key: "product", label: "📦 Product cut-out", help: "Tuned for jars, packaging, bottles and merch - finds the product even on busy shelves.", transparent: true, model: "bria-product-cutout" },
  { key: "shadow", label: "🌓 Cut-out + shadow", help: "Cut out and add a soft natural shadow, so products sit on the page instead of floating.", transparent: true, model: "bria-product-shadow" },
  { key: "packshot", label: "⬜ Studio packshot", help: "Product centred on a clean flat colour (white by default), ready for menus and listings.", transparent: false, model: "bria-product-packshot" },
  { key: "replace", label: "🏞 New background", help: "Keep the subject, describe a new background (wooden counter, soft green studio...).", transparent: false, model: "bria-replace-background" },
  { key: "blur", label: "🌫 Blur background", help: "Keep the subject sharp and soften what is behind it.", transparent: false, model: "bria-blur-background" },
  { key: "crop", label: "🔲 Crop to subject", help: "Crops tight around the subject, with the padding you pick.", transparent: false, model: "bria-crop-foreground" },
  { key: "erase-fg", label: "🧽 Remove the subject", help: "Takes the subject out and fills the scene in - a clean empty background to reuse.", transparent: false, model: "bria-erase-foreground" },
];

export function briaTool(key: unknown): BriaToolDef {
  return BRIA_TOOLS.find((t) => t.key === key) ?? BRIA_TOOLS[0];
}

export type BriaOpts = {
  /** cutout / product: RMBG 2.0 (fast) or RMBG 3.0 (finest edges, a few seconds). */
  model?: BriaModel;
  /** cutout: "only the jar", "the person and the dog" - guided cut (RMBG 2.0 only). */
  keep?: string;
  /** Keep soft see-through edges from a PNG that already had them (BRIA preserve_alpha). */
  preserveAlpha?: boolean;
  /** 0 = keep BRIA's soft edges; 1-254 = harden: alpha above it becomes solid, below it clear. */
  hardEdge?: number;
  /** Trim the empty see-through border after a cut-out (our server, free). */
  trim?: boolean;
  /** replace: the new background in words. */
  prompt?: string;
  /** replace: things to keep out of the new background. */
  avoid?: string;
  /** replace: BRIA mode - fast, base, high_control (default) or fibo2. */
  mode?: "fast" | "base" | "high_control" | "fibo2";
  /** blur: 1 (light) .. 5 (strong). */
  blur?: number;
  /** crop: padding in pixels around the subject. */
  padding?: number;
  /** packshot / shadow: background colour (#rrggbb). Shadow leaves it see-through when empty. */
  color?: string;
  /** shadow: regular (drop) or float. */
  shadowType?: "regular" | "float";
  /** shadow: 0-100. */
  shadowStrength?: number;
  /** Also look for a background when BRIA thinks there is none (busy product shots). */
  forceDetect?: boolean;
  /** Ask BRIA to check the picture (in and out) and refuse unsafe content. */
  moderate?: boolean;
};

const clampInt = (n: unknown, lo: number, hi: number, d: number): number => {
  const v = Math.round(Number(n));
  return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;
};
const HEX = /^#[0-9a-f]{6}$/i;
const cleanText = (s: unknown, max: number): string => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** Normalize user options (anything from the browser). PURE. */
export function cleanOpts(tool: BriaTool, raw: unknown): BriaOpts {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const keep = cleanText(o.keep, 300);
  const model: BriaModel = o.model === "RMBG3" && !keep ? "RMBG3" : "RMBG2";
  return {
    model,
    keep: tool === "cutout" ? keep : "",
    preserveAlpha: o.preserveAlpha !== false,
    hardEdge: clampInt(o.hardEdge, 0, 254, 0),
    trim: Boolean(o.trim),
    prompt: cleanText(o.prompt, 600),
    avoid: cleanText(o.avoid, 300),
    mode: (["fast", "base", "high_control", "fibo2"] as const).includes(o.mode as "fast") ? (o.mode as BriaOpts["mode"]) : "high_control",
    blur: clampInt(o.blur, 1, 5, 3),
    padding: clampInt(o.padding, 0, 500, 24),
    color: typeof o.color === "string" && HEX.test(o.color) ? o.color.toLowerCase() : "",
    shadowType: o.shadowType === "float" ? "float" : "regular",
    shadowStrength: clampInt(o.shadowStrength, 0, 100, 60),
    forceDetect: Boolean(o.forceDetect),
    moderate: Boolean(o.moderate),
  };
}

export type BriaRequest = { url: string; body: Record<string, unknown>; v1: boolean; model: string; note: string };

/**
 * Build the BRIA request for a tool. `image` is base64 (no data: prefix).
 * Returns an error string when the options are not enough (e.g. no prompt). PURE.
 */
export function briaRequest(tool: BriaTool, image: string, o: BriaOpts): BriaRequest | { error: string } {
  const mod = o.moderate ? { visual_input_content_moderation: true, visual_output_content_moderation: true } : {};
  const pa = o.preserveAlpha !== false;
  switch (tool) {
    case "cutout": {
      const body: Record<string, unknown> = { image, preserve_alpha: pa, sync: false, ...mod };
      if (o.keep) body.prompt = o.keep;
      else body.model = o.model === "RMBG3" ? "RMBG3" : "RMBG2";
      const model = o.keep ? "bria-rmbg-guided" : o.model === "RMBG3" ? "bria-rmbg-3.0" : "bria-rmbg-2.0";
      const note = o.keep ? `BRIA guided cut-out ("${o.keep}")` : o.model === "RMBG3" ? "BRIA RMBG 3.0 cut-out (finest edges)" : "BRIA RMBG 2.0 cut-out";
      return { url: `${BRIA_V2}/image/edit/remove_background`, body, v1: false, model, note };
    }
    case "product":
      return {
        url: `${BRIA_V2}/image/edit/product/cutout`,
        body: { image, model: o.model === "RMBG3" ? "RMBG3" : "RMBG2", preserve_alpha: pa, force_background_detection: Boolean(o.forceDetect), output_type: "png", sync: false, ...mod },
        v1: false,
        model: "bria-product-cutout",
        note: "BRIA product cut-out",
      };
    case "replace": {
      if (!o.prompt) return { error: "Describe the new background." };
      const body: Record<string, unknown> = { image, prompt: o.prompt, mode: o.mode ?? "high_control", refine_prompt: true, original_quality: true, force_background_detection: Boolean(o.forceDetect), sync: false };
      if (o.avoid) body.negative_prompt = o.avoid;
      if (o.moderate) body.visual_output_content_moderation = true;
      return { url: `${BRIA_V2}/image/edit/replace_background`, body, v1: false, model: "bria-replace-background", note: `BRIA new background ("${o.prompt.slice(0, 60)}")` };
    }
    case "blur":
      return { url: `${BRIA_V2}/image/edit/blur_background`, body: { image, scale: o.blur ?? 3, preserve_alpha: pa, sync: false, ...mod }, v1: false, model: "bria-blur-background", note: `BRIA blurred background (strength ${o.blur ?? 3})` };
    case "erase-fg":
      return { url: `${BRIA_V2}/image/edit/erase_foreground`, body: { image, preserve_alpha: pa, sync: false, ...mod }, v1: false, model: "bria-erase-foreground", note: "BRIA removed the subject" };
    case "crop":
      return { url: `${BRIA_V2}/image/edit/crop_foreground`, body: { image, padding: o.padding ?? 24, force_background_detection: Boolean(o.forceDetect), preserve_alpha: pa, sync: false, ...mod }, v1: false, model: "bria-crop-foreground", note: "BRIA cropped to the subject" };
    case "packshot":
      return {
        url: `${BRIA_V1}/product/packshot`,
        body: { file: image, background_color: o.color || "#FFFFFF", force_rmbg: Boolean(o.forceDetect), content_moderation: Boolean(o.moderate) },
        v1: true,
        model: "bria-product-packshot",
        note: `BRIA studio packshot (${o.color || "#ffffff"})`,
      };
    case "shadow": {
      const body: Record<string, unknown> = {
        file: image,
        type: o.shadowType ?? "regular",
        shadow_color: "#000000",
        shadow_intensity: o.shadowStrength ?? 60,
        force_rmbg: Boolean(o.forceDetect),
        preserve_alpha: pa,
        content_moderation: Boolean(o.moderate),
      };
      if (o.color) body.background_color = o.color;
      return { url: `${BRIA_V1}/product/shadow`, body, v1: true, model: "bria-product-shadow", note: `BRIA ${o.shadowType === "float" ? "float" : "drop"} shadow` };
    }
  }
}

export type BriaParsed =
  | { state: "done"; imageUrl: string }
  | { state: "pending"; statusUrl: string }
  | { state: "failed"; error: string };

/** Read any BRIA response (sync result, async accept, status poll, v1 result_url, errors). PURE. */
export function parseBria(status: number, json: unknown): BriaParsed {
  const j = (json && typeof json === "object" ? json : {}) as Record<string, unknown>;
  const result = (j.result && typeof j.result === "object" ? j.result : null) as Record<string, unknown> | null;
  const err = (j.error && typeof j.error === "object" ? j.error : null) as Record<string, unknown> | null;
  const msg = (): string => {
    const m = err?.message ?? err?.details ?? j.message ?? j.detail ?? j.error;
    const s = typeof m === "string" ? m : m ? JSON.stringify(m) : "";
    return s.slice(0, 240);
  };
  if (status === 401 || status === 403) return { state: "failed", error: "BRIA refused the API token (check BRIA_API_TOKEN)." };
  if (status === 402 || status === 460) return { state: "failed", error: "BRIA says the account is out of credits." };
  if (status === 415) return { state: "failed", error: "BRIA cannot read that picture type (JPEG, PNG or WEBP)." };
  if (status === 422) return { state: "failed", error: `BRIA would not process it${msg() ? `: ${msg()}` : " (content check or options)"}.` };
  if (status === 429) return { state: "failed", error: "BRIA is busy (rate limit) - try again in a minute." };
  if (j.status === "ERROR" || j.status === "UNKNOWN") return { state: "failed", error: `BRIA: ${msg() || "the job failed"}.` };
  const img = result?.image_url ?? j.result_url ?? (Array.isArray(j.result) ? ((j.result[0] as unknown[])?.[0] ?? null) : null);
  if (typeof img === "string" && /^https:\/\//.test(img)) return { state: "done", imageUrl: img };
  if (status >= 200 && status < 300 && (j.status === "IN_PROGRESS" || typeof j.status_url === "string" || typeof j.request_id === "string")) {
    const su = typeof j.status_url === "string" ? j.status_url : typeof j.request_id === "string" ? `${BRIA_V2}/status/${j.request_id}` : "";
    if (su) return { state: "pending", statusUrl: su };
  }
  return { state: "failed", error: `BRIA HTTP ${status}${msg() ? `: ${msg()}` : ""}.` };
}

/** Only BRIA's own hosts may be polled (no SSRF through a forged status URL). PURE. */
export function isBriaStatusUrl(u: string): boolean {
  try {
    const x = new URL(u);
    return x.protocol === "https:" && (x.hostname === "engine.prod.bria-api.com" || x.hostname.endsWith(".bria-api.com") || x.hostname.endsWith(".bria.ai"));
  } catch {
    return false;
  }
}

/** Harden edges: alpha > t -> 255, else 0 (RGBA bytes, in place). Returns the pixels made clear. PURE. */
export function hardenAlpha(d: Uint8Array | Uint8ClampedArray, t: number): number {
  let cleared = 0;
  for (let i = 3; i < d.length; i += 4) {
    if (d[i] > t) d[i] = 255;
    else {
      if (d[i] !== 0) cleared += 1;
      d[i] = 0;
    }
  }
  return cleared;
}

/** The input size BRIA gets: long side capped (keeps uploads fast and in BRIA's limits). PURE. */
export const BRIA_MAX_SIDE = 4096;
export function briaInputSize(w: number, h: number): { w: number; h: number; scaled: boolean } {
  const long = Math.max(w, h);
  if (!(long > BRIA_MAX_SIDE)) return { w, h, scaled: false };
  const k = BRIA_MAX_SIDE / long;
  return { w: Math.round(w * k), h: Math.round(h * k), scaled: true };
}

/** Media title for a result. PURE. */
export function briaTitle(tool: BriaTool, base: string): string {
  const what: Record<BriaTool, string> = { cutout: "no background", product: "product cut-out", replace: "new background", blur: "blurred background", "erase-fg": "background only", crop: "cropped", packshot: "packshot", shadow: "cut-out + shadow" };
  return `${cleanText(base, 90) || "Picture"} (${what[tool]})`;
}

// ─── self-tests ───────────────────────────────────────────────────────────
export function __runBriaCoreTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (c: boolean, label: string) => {
    if (c) passed += 1;
    else {
      failed += 1;
      console.error(`bria-core FAIL: ${label}`);
    }
  };
  // Tools
  ok(BRIA_TOOLS.length === 8 && new Set(BRIA_TOOLS.map((t) => t.key)).size === 8, "8 unique tools");
  ok(briaTool("nope").key === "cutout", "unknown tool -> cutout");
  // Options
  const o1 = cleanOpts("cutout", { model: "RMBG3", hardEdge: 999, blur: -4, padding: "12", color: "#ABCDEF", shadowType: "float" });
  ok(o1.model === "RMBG3" && o1.hardEdge === 254 && o1.blur === 1 && o1.padding === 12 && o1.color === "#abcdef" && o1.shadowType === "float", "options clamped");
  ok(cleanOpts("cutout", { model: "RMBG3", keep: "only the jar" }).model === "RMBG2", "RMBG3 cannot be combined with a prompt");
  ok(cleanOpts("product", { keep: "x" }).keep === "", "keep is cutout-only");
  ok(cleanOpts("cutout", { color: "red" }).color === "" && cleanOpts("cutout", null).preserveAlpha === true, "bad colour dropped; preserve alpha default on");
  // Requests
  const r1 = briaRequest("cutout", "AAA", cleanOpts("cutout", {}));
  ok(!("error" in r1) && r1.url.endsWith("/v2/image/edit/remove_background") && r1.body.model === "RMBG2" && r1.body.preserve_alpha === true && r1.model === "bria-rmbg-2.0", "default cut-out = RMBG 2.0");
  const r2 = briaRequest("cutout", "AAA", cleanOpts("cutout", { keep: "only the chair" }));
  ok(!("error" in r2) && r2.body.prompt === "only the chair" && !("model" in r2.body) && r2.model === "bria-rmbg-guided", "guided cut sends prompt, no model");
  const r3 = briaRequest("cutout", "AAA", cleanOpts("cutout", { model: "RMBG3", moderate: true }));
  ok(!("error" in r3) && r3.body.model === "RMBG3" && r3.body.visual_input_content_moderation === true && r3.model === "bria-rmbg-3.0", "RMBG 3 + moderation");
  ok("error" in briaRequest("replace", "AAA", cleanOpts("replace", {})), "replace needs words");
  const r4 = briaRequest("replace", "AAA", cleanOpts("replace", { prompt: "wooden counter", avoid: "people", mode: "fast" }));
  ok(!("error" in r4) && r4.body.negative_prompt === "people" && r4.body.mode === "fast", "replace body");
  const r5 = briaRequest("packshot", "AAA", cleanOpts("packshot", {}));
  ok(!("error" in r5) && r5.v1 && r5.url.endsWith("/v1/product/packshot") && r5.body.file === "AAA" && r5.body.background_color === "#FFFFFF", "packshot is v1 with white default");
  const r6 = briaRequest("shadow", "AAA", cleanOpts("shadow", { shadowStrength: 30 }));
  ok(!("error" in r6) && r6.body.shadow_intensity === 30 && !("background_color" in r6.body), "shadow stays see-through without a colour");
  const r7 = briaRequest("crop", "AAA", cleanOpts("crop", { padding: 0 }));
  ok(!("error" in r7) && r7.body.padding === 0, "crop padding 0 kept");
  // Parsing
  ok(parseBria(200, { result: { image_url: "https://x.bria/a.png" }, request_id: "1" }).state === "done", "sync result");
  const p2 = parseBria(202, { request_id: "abc", status_url: "https://engine.prod.bria-api.com/v2/status/abc" });
  ok(p2.state === "pending" && p2.statusUrl.endsWith("/abc"), "async accept");
  const p3 = parseBria(202, { request_id: "zz" });
  ok(p3.state === "pending" && p3.statusUrl === `${BRIA_V2}/status/zz`, "status url from request id");
  ok(parseBria(200, { status: "IN_PROGRESS", request_id: "abc" }).state === "pending", "poll in progress");
  const p4 = parseBria(200, { status: "ERROR", error: { message: "boom" } });
  ok(p4.state === "failed" && p4.error.includes("boom"), "job error message");
  ok(parseBria(200, { result_url: "https://s3/x.png" }).state === "done", "v1 result_url");
  ok(parseBria(401, {}).state === "failed" && (parseBria(401, {}) as { error: string }).error.includes("BRIA_API_TOKEN"), "401 names the token");
  ok((parseBria(422, { error: { message: "moderation" } }) as { error: string }).error.includes("moderation"), "422 detail");
  ok(parseBria(500, null).state === "failed", "5xx fails");
  // Hosts
  ok(isBriaStatusUrl("https://engine.prod.bria-api.com/v2/status/1") && !isBriaStatusUrl("https://evil.com/bria-api.com") && !isBriaStatusUrl("http://engine.prod.bria-api.com/x"), "status host allow-list");
  // Edges
  const px = new Uint8Array([0, 0, 0, 10, 0, 0, 0, 200, 0, 0, 0, 0, 0, 0, 0, 128]);
  const cl = hardenAlpha(px, 128);
  ok(px[3] === 0 && px[7] === 255 && px[11] === 0 && px[15] === 0 && cl === 2, "harden alpha");
  // Size
  ok(briaInputSize(8000, 2000).w === 4096 && briaInputSize(8000, 2000).h === 1024 && !briaInputSize(1000, 1000).scaled, "input size cap");
  ok(briaTitle("cutout", "  Logo ") === "Logo (no background)" && briaTitle("packshot", "") === "Picture (packshot)", "titles");
  return { passed, failed };
}
