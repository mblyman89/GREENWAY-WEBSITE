# D302 — Banner / Newsletter Studio smoke: findings & roadmap

## What was tested (live back office, creative content editor login)

I tested the Banner Studio (shop banner) and the Newsletter Studio (the "Test Newsletter" draft). Nothing was saved or published. On each page I tried every Smoke preset (fog, haze, joint, pipe, bong, thick rip, slow exhale, mushroom, smoke wall, puff puff pass, psychedelic), the "Start blank" intro recipes, and every "Animate everything in" preset.

## Findings

| # | Where | What was wrong | Cause |
|---|-------|----------------|-------|
| 1 | Newsletter Studio (and sometimes Banner Studio) | After picking any bong-hit preset (bong, thick rip, exhale, mushroom, wall, puffs, psychedelic) or an intro recipe with a hit, the canvas went **white with a broken-image icon**, or the smoke flickered and disappeared. | The bong hit was drawn by a WebGPU library. On computers with no WebGPU adapter (most office PCs, many laptops, all older phones) it reported `no-adapter`. Our fallback then destroyed the WebGL canvases. That fired "context lost", which rebuilt the canvases and retried WebGPU, over and over until the browser's 16-context limit killed the canvas. Whether the loop settled or killed the canvas depended on timing, which is why the same effect could work in Banner Studio but break in Newsletter Studio. |
| 2 | Both | When the fallback did draw, a smoke "blown across the screen" was a smooth analytic plume: no real curls, no rolling, no self-shadow. It read as a soft grey gradient rather than smoke. | The fallback was a simple noise shader, not a simulation. |
| 3 | Both | Fog, haze and the single-point wisp looked good. | No change needed (kept as is). |
| 4 | Both | Animate tab presets (Cascade, Soft fade, … Glitch) all applied and played. | No fault found. |
| 5 | Banner Studio hint | The panel said the real smoke needs WebGPU. | Out of date — now fixed. |

## What was done in D302

1. **Removed WebGPU completely** from the banner smoke. There is no more `no-adapter` path, so the loop is gone. Teardown is now guarded (`tearingDown`), so destroying our own canvases can never look like a lost context again.
2. **A real smoke simulation for every hit** (`smoke-fluid.ts`). It is a WebGL2 "Stable Fluids" solver:
   - semi-Lagrangian advection
   - vorticity confinement, which gives the curls and eddies
   - a 14–22-iteration pressure solve, so smoke rolls instead of stretching
   - heat-based buoyancy
   - fbm turbulence
   - density-gradient lighting with self-shadowing, so clouds look thick and 3-D
   - a "fresh vs. old" colour mix, so new smoke is bright and old smoke greys out
   - wide sources share their dye, so smoke walls and mushrooms do not become a flat grey sheet
   - thin smoke breaks into wisps rather than a veil
3. Each hit style (billow, rip, exhale, vortex, rolling mushroom, wall, puffs, blast) maps onto the sim's power, spread, source size, swirl, rise and linger settings, so the existing Studio sliders still work.
4. **Interactive hits** now swirl around the shopper's pointer.
5. **Phones:** a 96-cell sim / 288-pixel dye grid (desktop: 144 / 480). One frame costs about 0.25 ms on desktop. The sim pauses off screen like before. If a device cannot render to half-float textures, it falls back to the previous plume rather than breaking.
6. The GIF recorder, still/print and reduced-motion behaviour are unchanged. The D299 rules still hold.

## Roadmap (next, optional)

- **Phase 2 – look polish:** add an optional "lit from" direction per hit (match the photo's light). Add a warm/cool tint for coloured lighting.
- **Phase 3 – GIF quality:** record hits at the desktop sim size for newsletter GIFs. Add dithering control so soft smoke doesn't band in 256-colour GIFs.
- **Phase 4 – presets:** add "smoke ring" and "dragon breath (nose exhale)" presets on the same sim.
- **Housekeeping:** the `shaders` npm package is no longer used by the smoke. It can be removed in a later dependency cleanup.
