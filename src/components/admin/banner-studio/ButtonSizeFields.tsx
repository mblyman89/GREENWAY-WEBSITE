"use client";

/**
 * D-HERO-1 — custom button size per layout (width, height, text size with a
 * "Biggest text that fits" button), border thickness and an outline around
 * the letters. Computer and phone values are stored separately
 * (width/height/fontSize vs widthM/heightM/fontSizeM), so sizing one layout
 * never changes the other.
 */
import type { DesignButton, DesignDevice } from "@/lib/cms/banner-design-core";
import {
  BTN_BORDER_MAX,
  BTN_FONT_MAX,
  BTN_FONT_MIN,
  BTN_H_MAX,
  BTN_H_MIN,
  BTN_TEXT_STROKE_MAX,
  BTN_W_MAX,
  BTN_W_MIN,
  buttonDims,
  fitButtonFont,
  naturalButtonWidth,
} from "@/lib/cms/banner-split-core";
import { ColorField, NumberSlider, Toggle } from "./controls";

const chip = "rounded-full bg-white/10 px-3 py-1 text-xs text-white/85 hover:bg-white/20";

export function ButtonSizeFields({
  btn,
  device,
  patch,
}: {
  btn: DesignButton;
  device: DesignDevice;
  patch: (p: Partial<DesignButton>) => void;
}) {
  const mobile = device === "mobile";
  const d = buttonDims(btn, device);
  const k = mobile ? ({ w: "widthM", h: "heightM", f: "fontSizeM" } as const) : ({ w: "width", h: "height", f: "fontSize" } as const);
  const custom = btn[k.w] !== undefined || btn[k.h] !== undefined || btn[k.f] !== undefined;
  const reset = () => patch({ [k.w]: undefined, [k.h]: undefined, [k.f]: undefined });
  const fit = () => patch({ [k.f]: fitButtonFont(btn, device) });

  return (
    <div className="space-y-2 rounded-md border border-white/10 p-2">
      <p className="text-[0.7rem] font-semibold uppercase tracking-wide text-white/60">
        Custom size {mobile ? "— phone layout only" : "— computer layout only"}
      </p>
      <Toggle
        label="Set my own width"
        checked={d.w !== null}
        onChange={(on) => patch({ [k.w]: on ? naturalButtonWidth(btn, device) : undefined })}
      />
      {d.w !== null ? (
        <NumberSlider label="Width" value={d.w} min={BTN_W_MIN} max={Math.min(BTN_W_MAX, mobile ? 390 : 1200)} step={1} unit="px" onChange={(v) => patch({ [k.w]: v })} />
      ) : (
        <p className="text-xs text-white/50">Width now fits the words automatically.</p>
      )}
      <NumberSlider label="Height" value={d.h} min={BTN_H_MIN} max={mobile ? 200 : BTN_H_MAX} step={1} unit="px" onChange={(v) => patch({ [k.h]: v })} />
      <NumberSlider label="Text size" value={d.font} min={BTN_FONT_MIN} max={mobile ? 120 : BTN_FONT_MAX} step={0.5} unit="px" onChange={(v) => patch({ [k.f]: v })} />
      <div className="flex flex-wrap gap-2">
        <button type="button" className="rounded-full bg-[var(--admin-accent)] px-3 py-1 text-xs font-bold text-black" onClick={fit} title="Make the words as big as they can be inside this button">
          ⤢ Biggest text that fits
        </button>
        {custom ? (
          <button type="button" className={chip} onClick={reset}>
            Back to the {btn.size === "sm" ? "Small" : btn.size === "lg" ? "Large" : "Medium"} size
          </button>
        ) : null}
      </div>
      <p className="text-[0.7rem] text-white/45">Sizes are at the full-size {mobile ? "phone (390 px)" : "computer (1408 px)"} banner and scale with the screen like everything else.</p>

      <p className="pt-1 text-[0.7rem] font-semibold uppercase tracking-wide text-white/60">Border &amp; letter outline (both layouts)</p>
      {btn.style !== "ghost" ? (
        <NumberSlider label="Border thickness" value={btn.borderWidth ?? 1} min={0} max={BTN_BORDER_MAX} step={0.5} unit="px" onChange={(v) => patch({ borderWidth: v === 1 ? undefined : v })} />
      ) : (
        <p className="text-xs text-white/50">Text-link buttons have no border — pick Solid or Outline to get one.</p>
      )}
      <NumberSlider
        label="Outline around the letters"
        value={btn.textStroke ?? 0}
        min={0}
        max={BTN_TEXT_STROKE_MAX}
        step={0.5}
        unit="px"
        onChange={(v) => patch(v > 0 ? { textStroke: v, textStrokeColor: btn.textStrokeColor ?? "#000000" } : { textStroke: undefined, textStrokeColor: undefined })}
      />
      {btn.textStroke ? <ColorField label="Letter outline color" value={btn.textStrokeColor ?? "#000000"} onChange={(textStrokeColor) => patch({ textStrokeColor })} /> : null}
    </div>
  );
}
