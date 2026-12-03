"use client";

/**
 * R58-S1 — the live smoke / fog / haze layers of one banner (client only,
 * lazy: the public banner imports this through next/dynamic, so shoppers whose
 * banners have no smoke never download it).
 *
 * D302: bong hits / exhales are our own WebGL2 fluid simulation (smoke-fluid.ts)
 * on every browser. The old WebGPU engine (shaders.com) was dropped: where a
 * browser says it has WebGPU but has no GPU adapter (common, e.g. the Newsletter
 * Studio on many laptops) it failed, our fallback tore the canvas down, the
 * canvas re-tried WebGPU, failed again … and the hit never drew (or the canvas
 * went white). It also looked different from the GIF the Newsletter records.
 *
 * Plays exactly when: on screen, its carousel slide is shown, the tab is
 * visible, and the visitor hasn't asked for reduced motion. Each time a
 * carousel slide is shown again, "once" effects (hits) replay.
 *
 * Fallbacks: no float render targets → the hit uses our lighter plume; no WebGL2 → nothing
 * (the banner looks exactly as without smoke). Reduced motion → one still
 * frame of fog/haze (no movement), hits skipped, words shown at once.
 */
import { useEffect, useRef, useState } from "react";
import type { SmokeLayer } from "@/lib/cms/banner-atmos-core";
import { GlSmoke } from "./smoke-gl";

export type BannerSmokeProps = {
  layers: SmokeLayer[];
  /** Studio: changes to this number replay the effect. */
  replayKey?: number;
  /** D263: print designs show one still frame (paper doesn't move). */
  still?: boolean;
  /** D292: Newsletter Studio records the moving smoke into a GIF (keeps each drawn frame). */
  capture?: boolean;
  /** D299: Studio canvas — always moves, even when the computer asks for reduced motion (the owner is previewing on purpose). */
  preview?: boolean;
};

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export default function BannerSmokeClient({ layers, replayKey = 0, still: stillProp = false, capture = false, preview = false }: BannerSmokeProps) {
  // D299: a browser keeps ~16 WebGL canvases; past that it drops the oldest for good.
  // A dropped canvas is swapped for a fresh one (new key) when it is on screen again.
  const [gen, setGen] = useState(0);
  const drops = useRef(0);
  const backRef = useRef<HTMLCanvasElement>(null);
  const frontRef = useRef<HTMLCanvasElement>(null);
  const api = useRef<{ replay: () => void } | null>(null);
  const key = JSON.stringify(layers) + (stillProp ? "|still" : "") + (capture ? "|cap" : "") + (preview ? "|pv" : "");

  useEffect(() => {
    const back = backRef.current;
    const host = back?.parentElement;
    if (!back || !host) return;
    const still = stillProp || (!preview && !capture && reducedMotion());
    let lost = false;
    let released = false;
    // D302: our own teardown (destroy(true)) also fires "context lost" — that is not a drop.
    let tearingDown = false;
    const onLost = (e: Event) => {
      e.preventDefault();
      if (tearingDown) return;
      lost = true;
      sync();
    };
    const front = frontRef.current;
    back.addEventListener("webglcontextlost", onLost);
    front?.addEventListener("webglcontextlost", onLost);

    const mk = (c: HTMLCanvasElement | null, ls: SmokeLayer[]) => {
      if (!c || !ls.length) return null;
      try {
        const g = new GlSmoke(c, { still, capture });
        g.setLayers(ls);
        return g;
      } catch {
        if ((c.getContext("webgl2") as WebGL2RenderingContext | null)?.isContextLost()) lost = true;
        return null;
      }
    };
    const glLayers = (front: boolean) => layers.filter((l) => !!l.front === front && !(still && l.kind === "hit"));
    let backGl = mk(back, glLayers(false));
    let frontGl = mk(front, glLayers(true));

    const replay = () => {
      backGl?.replay();
      frontGl?.replay();
    };
    api.current = { replay };

    // D302: "smoke follows the mouse" — the visitor's pointer pushes the cloud.
    const interactive = !still && layers.some((l) => l.kind === "hit" && l.interactive);
    let lastP: { x: number; y: number; t: number } | null = null;
    const onMove = (e: PointerEvent) => {
      const r = host.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const x = (e.clientX - r.left) / r.width;
      const y = 1 - (e.clientY - r.top) / r.height;
      const t = performance.now();
      if (lastP && t > lastP.t) {
        const s = 1000 / Math.max(8, t - lastP.t);
        backGl?.push(x, y, (x - lastP.x) * s, (y - lastP.y) * s);
        frontGl?.push(x, y, (x - lastP.x) * s, (y - lastP.y) * s);
      }
      lastP = { x, y, t };
    };
    if (interactive) host.addEventListener("pointermove", onMove);

    // Visibility: on screen × slide shown × tab visible.
    let onScreen = false;
    const slide = host.closest("[data-gw-slide]");
    let wasShown = !slide || slide.getAttribute("data-gw-slide") !== "hidden";
    const sync = () => {
      const shown = !slide || slide.getAttribute("data-gw-slide") !== "hidden";
      const go = capture || (onScreen && shown && document.visibilityState === "visible"); // D292: the GIF recorder draws offscreen
      if (shown && !wasShown) replay();
      wasShown = shown;
      // D299: off screen = hand the GPU slot back, so only banners you can see hold one.
      if (!go && !onScreen && !capture && !still && (backGl || frontGl)) {
        tearingDown = true;
        backGl?.destroy(true);
        frontGl?.destroy(true);
        tearingDown = false;
        backGl = frontGl = null;
        released = true;
      }
      if (go && (released || (lost && drops.current < 30))) {
        if (lost) drops.current += 1;
        lost = released = false;
        setGen((g) => g + 1); // fresh canvases (a dropped canvas never draws again)
        return;
      }
      if (go) {
        backGl?.start();
        frontGl?.start();
      } else {
        backGl?.stop();
        frontGl?.stop();
      }
    };
    const io = new IntersectionObserver((es) => {
      for (const e of es) onScreen = e.isIntersecting;
      sync();
    });
    io.observe(host);
    const mo = slide ? new MutationObserver(sync) : null;
    mo?.observe(slide!, { attributes: true, attributeFilter: ["data-gw-slide"] });
    document.addEventListener("visibilitychange", sync);

    return () => {
      tearingDown = true;
      host.removeEventListener("pointermove", onMove);
      back.removeEventListener("webglcontextlost", onLost);
      front?.removeEventListener("webglcontextlost", onLost);
      io.disconnect();
      mo?.disconnect();
      document.removeEventListener("visibilitychange", sync);
      // D299: every rebuild gets fresh canvases (keyed below), so the old GPU slot is handed back now.
      backGl?.destroy(true);
      frontGl?.destroy(true);
      api.current = null;
    };
    // `key` captures every layer setting; editor/reveal re-init is cheap.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, gen]);

  useEffect(() => {
    if (replayKey) api.current?.replay();
  }, [replayKey]);

  const hasFront = layers.some((l) => l.front);
  const hideSm = layers.length > 0 && layers.every((l) => l.hideOnMobile);
  return (
    <>
      <canvas key={`b${gen}${key}`} ref={backRef} aria-hidden="true" className={`gw-smoke${hideSm ? " gw-hide-sm" : ""}`} />
      {hasFront ? <canvas key={`f${gen}${key}`} ref={frontRef} aria-hidden="true" className="gw-smoke" style={{ zIndex: 60 }} /> : null}
    </>
  );
}
