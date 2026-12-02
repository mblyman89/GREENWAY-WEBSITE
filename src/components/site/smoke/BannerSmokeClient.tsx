"use client";

/**
 * R58-S1 — the live smoke / fog / haze layers of one banner (client only,
 * lazy: the public banner imports this through next/dynamic, so shoppers whose
 * banners have no smoke never download it, and the WebGPU engine (shaders.com,
 * ~700 KB gz) only downloads when a banner actually has a bong hit AND the
 * browser has WebGPU).
 *
 * Plays exactly when: on screen, its carousel slide is shown, the tab is
 * visible, and the visitor hasn't asked for reduced motion. Each time a
 * carousel slide is shown again, "once" effects (hits) replay.
 *
 * Fallbacks: no WebGPU → the hit uses our WebGL2 plume; no WebGL2 → nothing
 * (the banner looks exactly as without smoke). Reduced motion → one still
 * frame of fog/haze (no movement), hits skipped, words shown at once.
 */
import { useEffect, useRef, useState } from "react";
import { hitPuffWindows, hitShaderProps, onceSeconds, type SmokeLayer } from "@/lib/cms/banner-atmos-core";
import { GlSmoke } from "./smoke-gl";

type ShaderInstance = { update(id: string, p: Record<string, unknown>): void; pause(): void; resume(): void; destroy(): void; getFailureReason(): string | null };

export type BannerSmokeProps = {
  layers: SmokeLayer[];
  /** Studio: changes to this number replay the effect. */
  replayKey?: number;
  /** D263: print designs show one still frame (paper doesn't move). */
  still?: boolean;
  /** D292: Newsletter Studio records the moving smoke into a GIF (keeps each drawn frame, no WebGPU). */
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
  const gpuRef = useRef<HTMLCanvasElement>(null);
  const api = useRef<{ replay: () => void } | null>(null);
  const key = JSON.stringify(layers) + (stillProp ? "|still" : "") + (capture ? "|cap" : "") + (preview ? "|pv" : "");

  useEffect(() => {
    const back = backRef.current;
    const host = back?.parentElement;
    if (!back || !host) return;
    const still = stillProp || (!preview && !capture && reducedMotion());
    let lost = false;
    let released = false;
    const onLost = (e: Event) => {
      e.preventDefault();
      lost = true;
      sync();
    };
    const front = frontRef.current;
    back.addEventListener("webglcontextlost", onLost);
    front?.addEventListener("webglcontextlost", onLost);
    const gpuHit = !still && !capture && typeof navigator !== "undefined" && "gpu" in navigator ? layers.find((l) => l.kind === "hit") : undefined;
    let gpuReady = false;
    let gpu: ShaderInstance | null = null;
    let gpuTimers: number[] = [];
    let alive = true;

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
    const glLayers = (front: boolean) => layers.filter((l) => !!l.front === front && !(still && l.kind === "hit") && !(gpuReady && l === gpuHit));
    let backGl = mk(back, glLayers(false));
    let frontGl = mk(front, glLayers(true));

    const phone = () => host.clientWidth < 768;
    const playHit = () => {
      if (!gpu || !gpuHit) return;
      gpuTimers.forEach((t) => window.clearTimeout(t));
      gpuTimers = [];
      const start = () => {
        // R60: pour for the chosen length, in one or more puffs.
        for (const [on, off] of hitPuffWindows(gpuHit)) {
          gpuTimers.push(window.setTimeout(() => gpu?.update("hit", hitShaderProps(gpuHit, phone(), true)), on * 1000));
          gpuTimers.push(window.setTimeout(() => gpu?.update("hit", hitShaderProps(gpuHit, phone(), false)), off * 1000));
        }
        if (!gpuHit.once) gpuTimers.push(window.setTimeout(start, (onceSeconds(gpuHit) + 1.5) * 1000));
      };
      gpuTimers.push(window.setTimeout(start, (gpuHit.delay ?? 0) * 1000));
    };

    const replay = () => {
      backGl?.replay();
      frontGl?.replay();
      playHit();
    };
    api.current = { replay };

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
        backGl?.destroy(true);
        frontGl?.destroy(true);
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
        gpu?.resume();
      } else {
        backGl?.stop();
        frontGl?.stop();
        gpu?.pause();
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

    // The real fluid-sim hit (WebGPU only), loaded on demand.
    if (gpuHit && gpuRef.current) {
      const canvas = gpuRef.current;
      void (async () => {
        try {
          const mod = await import("shaders/js");
          if (!alive || !mod.isWebGPUSupported()) return;
          const inst = (await mod.createShader(
            canvas,
            { components: [{ type: "Smoke", id: "hit", props: hitShaderProps(gpuHit, phone(), false) }] },
            { disableTelemetry: true, onError: () => fallback() },
          )) as ShaderInstance;
          if (!alive || inst.getFailureReason()) {
            inst.destroy();
            return;
          }
          gpu = inst;
          gpuReady = true;
          // Hand the hit over from the WebGL plume to the real simulation.
          if (gpuHit.front) frontGl?.setLayers(glLayers(true));
          else backGl?.setLayers(glLayers(false));
          canvas.style.opacity = "1";
          playHit();
          sync();
        } catch {
          /* stay on the WebGL plume */
        }
      })();
    }
    function fallback() {
      gpuReady = false;
      gpu?.destroy();
      gpu = null;
      if (gpuRef.current) gpuRef.current.style.opacity = "0";
      backGl?.destroy();
      frontGl?.destroy();
      backGl = mk(back, glLayers(false));
      frontGl = mk(front, glLayers(true));
      sync();
    }

    return () => {
      alive = false;
      back.removeEventListener("webglcontextlost", onLost);
      front?.removeEventListener("webglcontextlost", onLost);
      io.disconnect();
      mo?.disconnect();
      document.removeEventListener("visibilitychange", sync);
      gpuTimers.forEach((t) => window.clearTimeout(t));
      // D299: every rebuild gets fresh canvases (keyed below), so the old GPU slot is handed back now.
      backGl?.destroy(true);
      frontGl?.destroy(true);
      gpu?.destroy();
      api.current = null;
    };
    // `key` captures every layer setting; editor/reveal re-init is cheap.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, gen]);

  useEffect(() => {
    if (replayKey) api.current?.replay();
  }, [replayKey]);

  const hasFront = layers.some((l) => l.front);
  const gpuFront = layers.find((l) => l.kind === "hit")?.front;
  const hideSm = layers.length > 0 && layers.every((l) => l.hideOnMobile);
  return (
    <>
      <canvas key={`b${gen}${key}`} ref={backRef} aria-hidden="true" className={`gw-smoke${hideSm ? " gw-hide-sm" : ""}`} />
      <canvas key={`g${gen}${key}`} ref={gpuRef} aria-hidden="true" className="gw-smoke" style={{ opacity: 0, ...(gpuFront ? { zIndex: 60 } : {}) }} />
      {hasFront ? <canvas key={`f${gen}${key}`} ref={frontRef} aria-hidden="true" className="gw-smoke" style={{ zIndex: 60 }} /> : null}
    </>
  );
}
