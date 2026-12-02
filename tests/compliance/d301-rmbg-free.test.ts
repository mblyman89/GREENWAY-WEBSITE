/**
 * D301: "I want access to the free version ... Please allow me to use the
 * free version."
 *
 * Every Remove background uses the free, open RMBG 2.0 first (BRIA's free
 * Hugging Face Space, $0, optional HF_TOKEN for a daily allowance); the paid
 * BRIA API is the backup; the old key-out / FLUX / GPT path stays last.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { engineOrder, parseQueueMessage, RMBG_FREE_SPACE, splitSse, __runRmbgFreeCoreTests } from "@/lib/media/rmbg-free-core";
import { priceRow } from "@/lib/ai/ai-cost-core";

const read = (p: string) => readFileSync(p, "utf8");

describe("D301 free RMBG 2.0", () => {
  it("pure core self-tests pass and are registered", () => {
    const r = __runRmbgFreeCoreTests();
    expect(r.failed).toEqual([]);
    expect(r.passed).toBe(18);
    expect(read("scripts/compliance/run-pure-selftests.ts")).toContain('assertRan("rmbg-free-core", __runRmbgFreeCoreTests(), 18)');
  });

  it("reads the Space's real queue stream to the no_bg PNG", () => {
    const S = RMBG_FREE_SPACE;
    const sse =
      `data: {"msg":"estimation","event_id":"e","rank":0,"queue_size":1,"rank_eta":4.2}\n\n` +
      `data: {"msg":"process_starts","event_id":"e","eta":4.2}\n\n` +
      `data: {"msg":"process_completed","event_id":"e","success":true,"output":{"data":[[{"url":"${S}/gradio_api/file=/tmp/gradio/a/in.webp"},{"url":"${S}/gradio_api/file=/tmp/gradio/a/out.webp"}],{"path":"/tmp/gradio/b/no_bg_image.png","url":"${S}/gradio_api/file=/tmp/gradio/b/no_bg_image.png"}]}}\n\n`;
    const evs = splitSse(sse).messages.map((m) => parseQueueMessage(m, "e", S, false));
    expect(evs.at(-1)).toEqual({ state: "done", fileUrl: `${S}/gradio_api/file=/tmp/gradio/b/no_bg_image.png` });
  });

  it("free goes first; the paid API is the backup", () => {
    expect(engineOrder(undefined, null, true)).toEqual(["free", "paid"]);
    expect(engineOrder(undefined, null, false)).toEqual(["free"]);
  });

  it("every Remove background goes through briaOnBuffer, which tries the free Space first", () => {
    const srv = read("src/lib/media/bria-server.ts");
    expect(srv).toMatch(/freeRmbgCutout\(p\.buf\)/);
    expect(srv).toMatch(/export function isBriaConfigured\(\): boolean \{\s*return isFreeRmbgEnabled\(\) \|\| isBriaPaidConfigured\(\);/);
    expect(read("src/lib/media/rmbg-free-server.ts")).toMatch(/Authorization: `Bearer \$\{t\}`/);
    for (const f of ["src/app/admin/merch-studio/art-prep-actions.ts", "src/app/admin/marketing/print-studio/actions.ts", "src/lib/cms/newsletter-picture-server.ts", "src/lib/cms/newsletter-ai-server.ts"]) expect(read(f)).toMatch(/briaOnBuffer/);
  });

  it("free runs cost $0 in AI usage", () => {
    const row = { feature: "media.bria.cutout.free", model: "rmbg-2.0-free", prompt_tokens: 0, completion_tokens: 0, total_tokens: 0, estimated: true, ok: true, error_note: null, created_at: "2026-12-01T20:00:00Z" };
    expect(priceRow(row).cents).toBe(0);
    expect(priceRow(row).basis).toBe("free");
  });

  it("HF_TOKEN is documented", () => {
    expect(read(".env.example")).toMatch(/^HF_TOKEN=$/m);
  });
});
