"use client";

/**
 * D290: properties for the selected element in QR Label Studio. Every
 * element (QR, each text line, pictures, shapes, barcodes) gets the same box
 * controls: position, size, rotation (slider, -15/+15 nudges and one-tap
 * 0/90/180/270), lock and hide. Text adds font, size, bold/italic, caps,
 * letter spacing, line height, shrink-to-fit, white-on-black and an arc bend.
 */
import { FONTS, type DesignElement, type ImageElement, type ShapeElement, type TextElement, type BarcodeElement } from "@/lib/printing/qr-label-core";
import { NumberSlider, Segmented, SelectField, Toggle, studioInput, studioLabel } from "@/components/admin/banner-studio/controls";
import { useToast } from "@/components/admin/ux";
import { fileToLabelImage } from "./image-tools";
import { QrStylePanel } from "./QrStylePanel";

const r3 = (n: number) => Math.round(n * 1000) / 1000;

function InchField({ label, value, onChange, min = -20, max = 20 }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number }) {
  return (
    <label className="block text-[11px] text-white/60">
      {label}
      <input
        type="number"
        step={0.01}
        min={min}
        max={max}
        value={r3(value)}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (Number.isFinite(n)) onChange(Math.max(min, Math.min(max, n)));
        }}
        className={`${studioInput} py-1`}
      />
    </label>
  );
}

export function RotationControl({ value, onChange }: { value: number; onChange: (deg: number) => void }) {
  const norm = (d: number) => ((Math.round(d) % 360) + 360) % 360;
  return (
    <div>
      <span className={studioLabel}>Rotation</span>
      <div className="flex flex-wrap items-center gap-1">
        {[0, 90, 180, 270].map((d) => (
          <button key={d} type="button" onClick={() => onChange(d)} className={`rounded px-2 py-1 text-xs ${value === d ? "bg-[var(--admin-accent)] text-black" : "bg-black/30 text-white/70 hover:bg-white/10"}`}>
            {d}°
          </button>
        ))}
        <button type="button" title="Turn left 15°" onClick={() => onChange(norm(value - 15))} className="rounded bg-black/30 px-2 py-1 text-xs text-white/70 hover:bg-white/10">
          ↺ 15°
        </button>
        <button type="button" title="Turn right 15°" onClick={() => onChange(norm(value + 15))} className="rounded bg-black/30 px-2 py-1 text-xs text-white/70 hover:bg-white/10">
          ↻ 15°
        </button>
      </div>
      <div className="mt-1 flex items-center gap-2">
        <input type="range" min={0} max={359} value={value} onChange={(e) => onChange(norm(Number(e.target.value)))} className="h-2 flex-1 accent-[var(--admin-accent)]" aria-label="Rotation degrees" />
        <input type="number" min={0} max={359} value={value} onChange={(e) => onChange(norm(Number(e.target.value) || 0))} className={`${studioInput} w-16 py-1`} aria-label="Rotation (number)" />
        <span className="text-xs text-white/50">°</span>
      </div>
    </div>
  );
}

function TextFields({ el, patch }: { el: TextElement; patch: (p: Partial<TextElement>) => void }) {
  return (
    <div className="space-y-2">
      <label className="block text-xs text-white/70">
        Text <span className="text-white/40">(Enter = new line; tokens {"{n}"} {"{data}"} {"{col1}"} {"{date}"})</span>
        <textarea className={`${studioInput} min-h-[56px]`} value={el.text} maxLength={400} onChange={(e) => patch({ text: e.target.value })} />
      </label>
      <SelectField label="Font" value={el.font} options={FONTS.map((f) => ({ value: f.id, label: f.label }))} onChange={(font) => patch({ font })} />
      <NumberSlider label={el.fit ? "Largest size (shrinks to fit)" : "Size"} value={el.sizePt} min={3} max={120} step={0.5} unit="pt" onChange={(sizePt) => patch({ sizePt })} />
      <div className="flex flex-wrap gap-3">
        <Toggle label="Bold" checked={el.bold} onChange={(bold) => patch({ bold })} />
        <Toggle label="Italic" checked={el.italic} onChange={(italic) => patch({ italic })} />
        <Toggle label="ALL CAPS" checked={el.upper} onChange={(upper) => patch({ upper })} />
        <Toggle label="Shrink to fit" checked={el.fit} onChange={(fit) => patch({ fit })} />
        <Toggle label="White on black" checked={el.invert} onChange={(invert) => patch({ invert })} />
      </div>
      <Segmented label="Align" value={el.align} options={[{ value: "left", label: "Left" }, { value: "center", label: "Centre" }, { value: "right", label: "Right" }]} onChange={(align) => patch({ align })} />
      {!el.curve ? <Segmented label="Vertical" value={el.valign} options={[{ value: "top", label: "Top" }, { value: "middle", label: "Middle" }, { value: "bottom", label: "Bottom" }]} onChange={(valign) => patch({ valign })} /> : null}
      <NumberSlider label="Letter spacing" value={el.spacing} min={-10} max={60} unit="%" onChange={(spacing) => patch({ spacing })} />
      <NumberSlider label="Line height" value={el.lineHeight} min={80} max={200} unit="%" onChange={(lineHeight) => patch({ lineHeight })} />
      <NumberSlider label="Bend on an arc" value={el.curve} min={-300} max={300} step={5} unit="°" onChange={(curve) => patch({ curve })} hint="+ curves like a smile (bottom of a seal), - like a rainbow (top of a seal). 0 = straight." />
    </div>
  );
}

function ImageFields({ el, patch }: { el: ImageElement; patch: (p: Partial<ImageElement>) => void }) {
  const { toast } = useToast();
  const up = async (f: File | undefined, bw: boolean) => {
    if (!f) return;
    try {
      patch({ src: await fileToLabelImage(f, { knockOutWhite: true, blackAndWhite: bw }) });
    } catch (e) {
      toast({ tone: "error", message: e instanceof Error ? e.message : "Couldn't use that picture." });
    }
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <label className="cursor-pointer rounded-full bg-[var(--admin-accent)] px-3 py-1.5 text-xs font-black uppercase tracking-wide text-black">
          {el.src ? "Replace picture" : "Upload picture"}
          <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" onChange={(e) => void up(e.target.files?.[0], false)} />
        </label>
        <label className="cursor-pointer rounded-full bg-black/40 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-white/80 ring-1 ring-white/20">
          Upload as crisp black &amp; white
          <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" onChange={(e) => void up(e.target.files?.[0], true)} />
        </label>
      </div>
      <p className="text-[10px] text-white/45">White backgrounds are removed automatically so the picture can sit behind or beside the QR.</p>
      <NumberSlider label="Darkness" value={el.tone} min={5} max={100} unit="%" onChange={(tone) => patch({ tone })} hint="Lower it for a watermark. Turn on Halftone print so greys print as fine dots." />
    </div>
  );
}

function ShapeFields({ el, patch }: { el: ShapeElement; patch: (p: Partial<ShapeElement>) => void }) {
  return (
    <div className="space-y-2">
      <Segmented label="Shape" value={el.shape} options={[{ value: "rect", label: "Box" }, { value: "ellipse", label: "Circle / oval" }, { value: "line", label: "Line" }]} onChange={(shape) => patch({ shape })} />
      {el.shape !== "line" ? <Toggle label="Solid black fill" checked={el.fill} onChange={(fill) => patch({ fill })} /> : null}
      <NumberSlider label="Line thickness" value={el.strokePt} min={0} max={20} step={0.5} unit="pt" onChange={(strokePt) => patch({ strokePt })} />
      {el.shape === "rect" ? <NumberSlider label="Corner rounding" value={el.radius} min={0} max={1} step={0.01} unit="in" onChange={(radius) => patch({ radius })} /> : null}
    </div>
  );
}

function BarcodeFields({ el, patch }: { el: BarcodeElement; patch: (p: Partial<BarcodeElement>) => void }) {
  return (
    <div className="space-y-2">
      <label className="block text-xs text-white/70">
        Barcode value (Code 128)
        <input className={studioInput} value={el.value} maxLength={80} onChange={(e) => patch({ value: e.target.value })} placeholder="GW-{n}" />
      </label>
      <Toggle label="Show the text under the bars" checked={el.showText} onChange={(showText) => patch({ showText })} />
    </div>
  );
}

export function ElementPanel({ el, patch }: { el: DesignElement; patch: (p: Partial<DesignElement>) => void }) {
  const isQr = el.type === "qr";
  return (
    <div className="space-y-3">
      {el.type === "qr" ? <QrStylePanel art={el.art} onChange={(art) => patch({ art } as Partial<DesignElement>)} /> : null}
      {el.type === "text" ? <TextFields el={el} patch={patch as (p: Partial<TextElement>) => void} /> : null}
      {el.type === "image" ? <ImageFields el={el} patch={patch as (p: Partial<ImageElement>) => void} /> : null}
      {el.type === "shape" ? <ShapeFields el={el} patch={patch as (p: Partial<ShapeElement>) => void} /> : null}
      {el.type === "code128" ? <BarcodeFields el={el} patch={patch as (p: Partial<BarcodeElement>) => void} /> : null}
      <div className="rounded border border-white/10 p-2">
        <span className={studioLabel}>Position &amp; size (inches)</span>
        <div className="grid grid-cols-4 gap-1">
          <InchField label="Left" value={el.x} onChange={(x) => patch({ x })} />
          <InchField label="Top" value={el.y} onChange={(y) => patch({ y })} />
          <InchField label={isQr ? "Size" : "Width"} value={el.w} min={0.05} onChange={(w) => patch(isQr ? { w, h: w } : { w })} />
          {isQr ? null : <InchField label="Height" value={el.h} min={0.02} onChange={(h) => patch({ h })} />}
        </div>
        <div className="mt-2">
          <RotationControl value={el.rot} onChange={(rot) => patch({ rot })} />
        </div>
        <div className="mt-2 flex gap-3">
          <Toggle label="Lock (no dragging)" checked={!!el.locked} onChange={(locked) => patch({ locked: locked || undefined })} />
          <Toggle label="Hide" checked={!!el.hidden} onChange={(hidden) => patch({ hidden: hidden || undefined })} />
        </div>
      </div>
    </div>
  );
}
