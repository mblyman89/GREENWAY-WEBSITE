/**
 * D299: "the animate effects and the smoke and fog effects are no longer
 * working properly" in the Banner Studio and the Newsletter Studio.
 *
 * Causes fixed:
 *  1. Browsers keep only ~16 WebGL canvases. Every smoke rebuild (each slider
 *     move) kept its GPU context, and off-screen banners held theirs, so after
 *     a while the browser silently dropped them and the smoke never drew
 *     again. Now: each rebuild gets fresh canvases and hands the old context
 *     back; off-screen smoke releases its slot; a dropped canvas is replaced.
 *  2. A computer set to "reduce motion" froze the smoke and skipped every
 *     entrance, even in the Studio where the owner presses Play on purpose.
 *     The Studio canvas and the GIF recorder now always play (the public
 *     site still respects the setting).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");

describe("D299 studio motion", () => {
  const smoke = read("src/components/site/smoke/BannerSmokeClient.tsx");
  it("smoke hands GPU slots back and recovers lost canvases", () => {
    expect(smoke).toContain("webglcontextlost");
    expect(smoke).toContain("backGl?.destroy(true)");
    expect(smoke).toMatch(/key=\{`b\$\{gen\}\$\{key\}`\}/);
  });
  it("Studio smoke and entrances ignore reduced motion (preview)", () => {
    expect(smoke).toContain("!preview && !capture && reducedMotion()");
    expect(read("src/components/site/BannerEntrances.tsx")).toContain("!preview && window.matchMedia");
    expect(read("src/components/admin/banner-studio/CanvasParts.tsx")).toContain('auto={false} preview />');
    expect(read("src/components/admin/banner-studio/StudioCanvas.tsx")).toContain("still={!!design.frame.print} preview />");
    expect(read("src/components/site/DesignedBanner.tsx")).toContain("preview={capture}");
  });
  it("public site still respects reduced motion", () => {
    const css = read("src/app/globals.css");
    expect(css).toContain(".gw-m:not(.gw-sframe *)");
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.gw-enp \[data-gw-enter\]/);
  });
});
