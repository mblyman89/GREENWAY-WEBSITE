/**
 * D300: "upgrade and enhance our background removal feature. It needs to be
 * applied to all places that use the background removal feature. I want to
 * use BRIA RMBG-2.0 ... use all of its features and methods."
 *
 * Every Remove background path runs BRIA first (when BRIA_API_TOKEN is set)
 * and keeps the old key-out / FLUX path as the fallback; every studio and the
 * Media library show the BRIA background tools; BRIA calls are priced.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BRIA_TOOLS, briaRequest, cleanOpts, parseBria, __runBriaCoreTests } from "@/lib/media/bria-core";
import { priceRow } from "@/lib/ai/ai-cost-core";

const read = (p: string) => readFileSync(p, "utf8");

describe("D300 BRIA background removal", () => {
  it("pure core self-tests pass", () => {
    const r = __runBriaCoreTests();
    expect(r.failed).toBe(0);
    expect(r.passed).toBeGreaterThanOrEqual(27);
  });

  it("offers every BRIA background tool", () => {
    expect(BRIA_TOOLS.map((t) => t.key).sort()).toEqual(["blur", "crop", "cutout", "erase-fg", "packshot", "product", "replace", "shadow"]);
  });

  it("default cut-out is RMBG 2.0 on the v2 endpoint, async", () => {
    const r = briaRequest("cutout", "B64", cleanOpts("cutout", {}));
    expect("error" in r).toBe(false);
    if ("error" in r) return;
    expect(r.url).toBe("https://engine.prod.bria-api.com/v2/image/edit/remove_background");
    expect(r.body).toMatchObject({ image: "B64", model: "RMBG2", preserve_alpha: true, sync: false });
    expect(parseBria(202, { request_id: "x", status_url: "https://engine.prod.bria-api.com/v2/status/x" }).state).toBe("pending");
  });

  it("every remove-background server path goes through BRIA first", () => {
    expect(read("src/app/admin/merch-studio/art-prep-actions.ts")).toMatch(/briaOnBuffer\(\{ tool: "cutout"[^]*merch\.art\.remove_bg\.bria/);
    const print = read("src/app/admin/marketing/print-studio/actions.ts");
    expect(print).toMatch(/print\.layer\.remove_bg\.bria/);
    expect(print).toMatch(/print\.layer\.key_out\.bria/);
    expect(read("src/lib/cms/newsletter-picture-server.ts")).toMatch(/def\.key === "remove-bg" && isBriaConfigured\(\)/);
    const ai = read("src/lib/cms/newsletter-ai-server.ts");
    expect(ai).toMatch(/p\.removeBackground && p\.sourceUrl && isBriaConfigured\(\)/);
    expect(ai).toMatch(/briaCutoutOrNull/);
  });

  it("the BRIA panel is in every studio and the Media library", () => {
    for (const f of [
      "src/components/admin/newsletter/CanvasPictureTools.tsx",
      "src/components/admin/print-studio/PrintPictureTools.tsx",
      "src/components/admin/banner-studio/PicturesPanel.tsx",
      "src/components/admin/merch-studio/ArtLibraryPanel.tsx",
      "src/components/admin/media/MediaBriaPanel.tsx",
    ]) expect(read(f)).toMatch(/<BriaBackgroundStudio/);
    expect(read("src/app/admin/media/[id]/page.tsx")).toMatch(/<MediaBriaPanel/);
  });

  it("BRIA calls show in AI usage dollars", () => {
    const row = { feature: "media.bria.cutout", model: "bria-rmbg-2.0", prompt_tokens: 0, completion_tokens: 0, total_tokens: 0, estimated: true, ok: true, error_note: null, created_at: "2026-12-01T20:00:00Z" };
    expect(priceRow(row)).toMatchObject({ cents: 1.8, provider: "BRIA", basis: "list-price" });
  });

  it("the token is documented", () => {
    expect(read(".env.example")).toMatch(/^BRIA_API_TOKEN=/m);
  });
});
