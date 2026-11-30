"use client";

/**
 * D290: the QR code controls in QR Label Studio. What it opens (website with
 * tracking, phone, text, email, map, Wi-Fi, contact card, plain text), the
 * look (12 module shapes incl. pot leaves, 6 eye frames, 7 eye centres,
 * shape size), one-click looks, your logo in the middle (knocked out, level
 * H) or behind the code (transparent QR over a pale logo + white halo),
 * error-correction, quiet zone, screen colours/gradients for downloads.
 */
import { useMemo, useState } from "react";
import { QR_CONTENT_KINDS, type QrContent } from "@/lib/printing/qr-design-core";
import { EYE_BALLS, EYE_FRAMES, MODULE_SHAPES, qrArtSvg, type QrArt } from "@/lib/printing/qr-art-core";
import { ColorField, NumberSlider, Segmented, Toggle, studioInput, studioLabel } from "@/components/admin/banner-studio/controls";
import { useToast } from "@/components/admin/ux";
import { fileToLabelImage } from "./image-tools";

const SITE = "https://greenwaymarijuana.com";
const SAMPLE = { kind: "text" as const, value: "GREENWAY" };

/** One-click looks (all tested with the scan check at label sizes). */
export const QR_LOOKS: { id: string; label: string; art: Partial<QrArt> }[] = [
  { id: "classic", label: "Classic", art: { module: "square", moduleScale: 100, eyeFrame: "square", eyeBall: "square" } },
  { id: "soft", label: "Soft modern", art: { module: "rounded", moduleScale: 92, eyeFrame: "rounded", eyeBall: "rounded" } },
  { id: "dots", label: "Dots", art: { module: "dots", moduleScale: 90, eyeFrame: "circle", eyeBall: "circle" } },
  { id: "fluid", label: "Liquid", art: { module: "fluid", moduleScale: 100, eyeFrame: "cushion", eyeBall: "rounded" } },
  { id: "leafy", label: "420 leaves", art: { module: "leaf", moduleScale: 100, eyeFrame: "leaf", eyeBall: "rounded" } },
  { id: "stars", label: "Starry", art: { module: "star", moduleScale: 100, eyeFrame: "rounded", eyeBall: "star" } },
  { id: "gem", label: "Gems", art: { module: "diamond", moduleScale: 100, eyeFrame: "square", eyeBall: "diamond" } },
  { id: "love", label: "Hearts", art: { module: "heart", moduleScale: 96, eyeFrame: "circle", eyeBall: "heart" } },
  { id: "hex", label: "Honeycomb", art: { module: "hexagon", moduleScale: 96, eyeFrame: "cushion", eyeBall: "circle" } },
  { id: "bars", label: "Pinstripe", art: { module: "vbars", moduleScale: 88, eyeFrame: "rounded", eyeBall: "square" } },
];

function Swatch({ art, active, label, onClick }: { art: QrArt; active: boolean; label: string; onClick: () => void }) {
  const svg = useMemo(() => {
    const r = qrArtSvg({ ...art, content: SAMPLE, logo: { ...art.logo, mode: "none" }, quiet: 1, color: { ...art.color, fg: "#000000", eye: "#000000", gradient: "none" } }, 64, true);
    return r.ok ? r.svg : "";
  }, [art]);
  return (
    <button
      type="button"
      title={label}
      onClick={onClick}
      aria-pressed={active}
      className={`flex min-w-0 flex-col items-center gap-1 rounded-md p-1 text-[10px] leading-tight ${active ? "bg-[var(--admin-accent-soft)] text-[var(--admin-accent)] ring-1 ring-[var(--admin-accent)]" : "bg-black/30 text-white/70 hover:bg-white/10"}`}
    >
      <span className="block aspect-square w-full max-w-12 rounded bg-white p-0.5 [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
      <span className="line-clamp-2 text-center">{label}</span>
    </button>
  );
}

function ContentFields({ c, set }: { c: QrContent; set: (p: Partial<QrContent>) => void }) {
  const input = (label: string, value: string | undefined, on: (v: string) => void, ph = "") => (
    <label className="block text-xs text-white/70">
      {label}
      <input className={studioInput} value={value ?? ""} placeholder={ph} onChange={(e) => on(e.target.value)} />
    </label>
  );
  return (
    <div className="space-y-2">
      <label className="block text-xs text-white/70">
        When scanned, open
        <select className={studioInput} value={c.kind} onChange={(e) => set({ kind: e.target.value as QrContent["kind"] })}>
          {QR_CONTENT_KINDS.map((k) => (
            <option key={k.id} value={k.id}>
              {k.label}
            </option>
          ))}
        </select>
      </label>
      {c.kind === "url" ? (
        <>
          {input("Link", c.value, (value) => set({ value }), SITE)}
          <div className="grid grid-cols-3 gap-1">
            {input("Track: source", c.utm?.source, (source) => set({ utm: { medium: "", campaign: "", ...c.utm, source } }), "label")}
            {input("medium", c.utm?.medium, (medium) => set({ utm: { source: "", campaign: "", ...c.utm, medium } }), "qr")}
            {input("campaign", c.utm?.campaign, (campaign) => set({ utm: { source: "", medium: "", ...c.utm, campaign } }), "jar-tags")}
          </div>
        </>
      ) : c.kind === "wifi" ? (
        <>
          {input("Network name", c.ssid, (ssid) => set({ ssid }))}
          {input("Password", c.password, (password) => set({ password }))}
          <Segmented label="Security" value={c.security ?? "WPA"} options={[{ value: "WPA", label: "WPA/WPA2" }, { value: "WEP", label: "WEP" }, { value: "nopass", label: "Open" }]} onChange={(security) => set({ security })} />
        </>
      ) : c.kind === "vcard" ? (
        <>
          {input("Name", c.name, (name) => set({ name }), "Greenway Marijuana")}
          {input("Company", c.org, (org) => set({ org }))}
          {input("Phone", c.value, (value) => set({ value }))}
          {input("Email", c.email, (email) => set({ email }))}
          {input("Website", c.url, (url) => set({ url }))}
          {input("Address", c.address, (address) => set({ address }))}
        </>
      ) : (
        <>
          {input(c.kind === "map" ? "Address" : c.kind === "email" ? "Email address" : c.kind === "text" ? "Text" : "Phone number", c.value, (value) => set({ value }))}
          {c.kind === "sms" || c.kind === "email" ? input(c.kind === "sms" ? "Message" : "Subject", c.body, (body) => set({ body })) : null}
        </>
      )}
      <p className="text-[10px] text-white/45">
        Batch tokens work here too: <code>{"{n}"}</code> number, <code>{"{data}"}</code> pasted row, <code>{"{col1}"}</code>…<code>{"{col5}"}</code>, <code>{"{date}"}</code>.
      </p>
    </div>
  );
}

export function QrStylePanel({ art, onChange }: { art: QrArt; onChange: (a: QrArt) => void }) {
  const { toast } = useToast();
  const [tab, setTab] = useState<"content" | "look" | "logo" | "expert">("content");
  const [knock, setKnock] = useState(true);
  const set = (p: Partial<QrArt>) => onChange({ ...art, ...p });
  const setLogo = (p: Partial<QrArt["logo"]>) => set({ logo: { ...art.logo, ...p } });
  const setColor = (p: Partial<QrArt["color"]>) => set({ color: { ...art.color, ...p } });
  const upload = async (f: File | undefined) => {
    if (!f) return;
    try {
      const src = await fileToLabelImage(f, { knockOutWhite: knock });
      setLogo({ src, mode: art.logo.mode === "none" ? "center" : art.logo.mode });
      toast({ tone: "success", message: "Logo added. Run the scan check before printing a batch." });
    } catch (e) {
      toast({ tone: "error", message: e instanceof Error ? e.message : "Couldn't use that picture." });
    }
  };
  return (
    <div className="space-y-3 rounded-md border border-[#ffd700]/30 bg-[#ffd700]/5 p-2">
      <div className="flex flex-wrap gap-1" role="tablist" aria-label="QR settings">
        {(
          [
            ["content", "What it opens"],
            ["look", "Style"],
            ["logo", "Logo"],
            ["expert", "Expert"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`rounded px-2 py-1 text-xs font-semibold ${tab === id ? "bg-[#ffd700] text-black" : "bg-black/30 text-white/70 hover:bg-white/10"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "content" ? <ContentFields c={art.content} set={(p) => set({ content: { ...art.content, ...p } })} /> : null}

      {tab === "look" ? (
        <div className="space-y-3">
          <div>
            <span className={studioLabel}>One-click looks</span>
            <div className="grid grid-cols-5 gap-1">
              {QR_LOOKS.map((l) => {
                const a = { ...art, ...l.art };
                const active = art.module === a.module && art.eyeFrame === a.eyeFrame && art.eyeBall === a.eyeBall && art.moduleScale === a.moduleScale;
                return <Swatch key={l.id} art={a} active={active} label={l.label} onClick={() => set(l.art)} />;
              })}
            </div>
          </div>
          <div>
            <span className={studioLabel}>Dot shape</span>
            <div className="grid grid-cols-4 gap-1 sm:grid-cols-6">
              {MODULE_SHAPES.map((m) => (
                <Swatch key={m.id} art={{ ...art, module: m.id }} active={art.module === m.id} label={m.label} onClick={() => set({ module: m.id })} />
              ))}
            </div>
          </div>
          <NumberSlider label="Shape size inside each square" value={art.moduleScale} min={50} max={100} unit="%" onChange={(moduleScale) => set({ moduleScale })} hint="Smaller = airier, more designer. Bigger = sturdier scans." />
          <div>
            <span className={studioLabel}>Corner eye frame</span>
            <div className="grid grid-cols-4 gap-1 sm:grid-cols-6">
              {EYE_FRAMES.map((m) => (
                <Swatch key={m.id} art={{ ...art, eyeFrame: m.id }} active={art.eyeFrame === m.id} label={m.label} onClick={() => set({ eyeFrame: m.id })} />
              ))}
            </div>
          </div>
          <div>
            <span className={studioLabel}>Corner eye centre</span>
            <div className="grid grid-cols-4 gap-1 sm:grid-cols-7">
              {EYE_BALLS.map((m) => (
                <Swatch key={m.id} art={{ ...art, eyeBall: m.id }} active={art.eyeBall === m.id} label={m.label} onClick={() => set({ eyeBall: m.id })} />
              ))}
            </div>
            <p className="mt-1 text-[10px] text-white/45">Fancy centres (star, leaf, heart, diamond) sit on a solid core so phones still lock on. Check the scan grade after changing them.</p>
          </div>
        </div>
      ) : null}

      {tab === "logo" ? (
        <div className="space-y-2">
          <Segmented
            label="Logo placement"
            value={art.logo.mode}
            options={[
              { value: "none", label: "No logo" },
              { value: "center", label: "In the middle" },
              { value: "behind", label: "Behind the code" },
            ]}
            onChange={(mode) => setLogo({ mode, sizePct: mode === "behind" ? Math.max(30, art.logo.sizePct < 30 ? 80 : art.logo.sizePct) : Math.min(30, art.logo.sizePct > 30 ? 22 : art.logo.sizePct) })}
          />
          <div className="flex flex-wrap items-center gap-2">
            <label className="cursor-pointer rounded-full bg-[var(--admin-accent)] px-3 py-1.5 text-xs font-black uppercase tracking-wide text-black">
              {art.logo.src ? "Replace logo" : "Upload logo"}
              <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" onChange={(e) => void upload(e.target.files?.[0])} />
            </label>
            {art.logo.src ? (
              <button type="button" className="text-xs text-white/60 underline" onClick={() => setLogo({ src: null })}>
                Remove
              </button>
            ) : null}
            {art.logo.src ? (
              <span className="inline-block h-10 w-10 rounded p-0.5" style={{ background: "repeating-conic-gradient(#d4d4d4 0% 25%, #ffffff 0% 50%) 50% / 8px 8px" }} title="Checkerboard = transparent">
                <span className="block h-full w-full bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url(${art.logo.src})` }} />
              </span>
            ) : null}
          </div>
          <Toggle label="Remove white background when uploading (recommended)" checked={knock} onChange={setKnock} />
          {art.logo.mode === "center" ? (
            <>
              <NumberSlider label="Logo size" value={art.logo.sizePct} min={8} max={30} unit="%" onChange={(sizePct) => setLogo({ sizePct })} hint="Up to about 22% is safe. Error-correction switches to H (30% repair) automatically." />
              <Segmented label="Clear space shape" value={art.logo.shape} options={[{ value: "square", label: "Square" }, { value: "circle", label: "Circle" }]} onChange={(shape) => setLogo({ shape })} />
              <NumberSlider label="Clear margin round the logo" value={art.logo.pad} min={0} max={3} unit="mod" onChange={(pad) => setLogo({ pad })} />
            </>
          ) : null}
          {art.logo.mode === "behind" ? (
            <>
              <NumberSlider label="Logo size" value={art.logo.sizePct} min={30} max={100} unit="%" onChange={(sizePct) => setLogo({ sizePct })} />
              <NumberSlider label="Logo darkness" value={art.logo.tone} min={5} max={100} unit="%" onChange={(tone) => setLogo({ tone })} hint="15-35% looks great and scans. Turn on Halftone print (Label tab) so greys print as fine dots." />
              <Toggle label="White halo round every dot (helps scanning over artwork)" checked={art.halo} onChange={(halo) => set({ halo })} />
            </>
          ) : null}
          <p className="text-[10px] text-white/45">The QR itself has no background, so it sits on anything. A light background behind it keeps the contrast high.</p>
        </div>
      ) : null}

      {tab === "expert" ? (
        <div className="space-y-2">
          <Segmented
            label="Error correction"
            value={art.level}
            options={[
              { value: "auto", label: "Auto", title: "M normally, H with a logo" },
              { value: "L", label: "L 7%" },
              { value: "M", label: "M 15%" },
              { value: "Q", label: "Q 25%" },
              { value: "H", label: "H 30%" },
            ]}
            onChange={(level) => set({ level })}
          />
          <p className="text-[10px] text-white/45">Higher = survives scratches and logos, but more (smaller) dots. ISO/IEC 18004 recovery: L 7%, M 15%, Q 25%, H 30%.</p>
          <NumberSlider label="Quiet zone (blank border)" value={art.quiet} min={0} max={8} unit="mod" onChange={(quiet) => set({ quiet })} hint="The standard is 4 modules. Use less only when the label edge or white space gives the room." />
          <Toggle label="White halo round every dot" checked={art.halo} onChange={(halo) => set({ halo })} />
          <div className="rounded border border-white/10 p-2">
            <p className="mb-1 text-[11px] font-semibold text-white/70">Screen &amp; download colours</p>
            <p className="mb-2 text-[10px] text-white/45">The Brother prints black. These colours are for PNG/SVG downloads (stickers, socials, menus).</p>
            <ColorField label="Code colour" value={art.color.fg} onChange={(fg) => setColor({ fg })} />
            <ColorField label="Eye colour" value={art.color.eye} onChange={(eye) => setColor({ eye })} />
            <Segmented label="Gradient" value={art.color.gradient} options={[{ value: "none", label: "None" }, { value: "linear", label: "Linear" }, { value: "radial", label: "Radial" }]} onChange={(gradient) => setColor({ gradient })} />
            {art.color.gradient !== "none" ? (
              <>
                <ColorField label="Gradient end colour" value={art.color.fg2} onChange={(fg2) => setColor({ fg2 })} />
                {art.color.gradient === "linear" ? <NumberSlider label="Gradient angle" value={art.color.angle} min={0} max={359} unit="°" onChange={(angle) => setColor({ angle })} /> : null}
              </>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
