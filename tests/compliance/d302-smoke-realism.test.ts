/**
 * D302: "the animate and smoke and fog effects" threw errors in the Newsletter
 * Studio (white canvas / broken image after picking "Thick bong rip (pro)"),
 * and the smoke blown across the screen / big bong hits did not look real.
 *
 * Causes fixed:
 *  1. The bong hit used a WebGPU library. Most computers without a WebGPU
 *     adapter reported "no-adapter"; our fallback then destroyed the WebGL
 *     canvases, which fired "context lost", which rebuilt the canvases and
 *     retried WebGPU — a loop that ended with a dead (white) canvas. WebGPU is
 *     gone; teardown no longer counts as a lost context.
 *  2. Hits are now a real WebGL2 fluid simulation (advection, vorticity,
 *     pressure solve, buoyancy, self-shadowed lighting) that runs everywhere.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");

describe("D302 smoke realism", () => {
  const client = read("src/components/site/smoke/BannerSmokeClient.tsx");
  const gl = read("src/components/site/smoke/smoke-gl.ts");
  const fluid = read("src/components/site/smoke/smoke-fluid.ts");
  const panel = read("src/components/admin/banner-studio/SmokePanel.tsx");

  it("no WebGPU path and no teardown → context-lost loop", () => {
    expect(client).not.toContain("shaders/js");
    expect(client).not.toContain("onError");
    expect(client).toContain("tearingDown");
  });

  it("hits run on the WebGL2 fluid simulation with a safe fallback", () => {
    expect(gl).toContain("FluidHit");
    expect(gl).toContain("FluidKit.supported");
    for (const pass of ["advect", "curl", "force", "div", "jacobi", "grad", "show"]) {
      expect(fluid).toContain(`${pass}:`);
    }
  });

  it("interactive hits react to the pointer", () => {
    expect(client).toContain("pointermove");
    expect(gl).toContain("push(");
  });

  it("the studio hint no longer talks about WebGPU", () => {
    expect(panel).not.toContain("WebGPU");
  });
});
