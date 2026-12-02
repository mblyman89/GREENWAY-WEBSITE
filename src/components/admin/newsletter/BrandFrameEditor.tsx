"use client";

/**
 * BrandFrameEditor: D243 E-1 (SOP-22 G-121), rebuilt in D297.
 *
 * Owner/admin settings for the newsletter header and footer. The preview on
 * the right is the real email renderer (only the header and the footer, no
 * sample words), in the dark and the light look, so what you see is what
 * members get and what the Studio's step 5 preview shows.
 *
 * D297: a "My design" header (text boxes you drag, resize and style),
 * a picture/colour behind the header and the footer, spacing controls,
 * and every footer wording editable (the four warnings and the unsubscribe
 * link stay, always).
 */
import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { Button, Input, Select, Textarea } from "@/components/admin/ui";
import { ContentImageField, type MediaChoice } from "@/components/admin/ContentImageField";
import {
  FOOTER_H_MAX,
  FRAME_ALL_STYLES,
  HEADER_H_MAX,
  FRAME_LOGO_MAX,
  FRAME_LOGO_MIN,
  FRAME_NOTE_MAX,
  FRAME_STYLE_LABEL,
  FRAME_TAGLINE_MAX,
  FRAME_TITLE_MAX,
  SOCIAL_KEYS,
  boxesBottom,
  frameLogoSrc,
  issueLine,
  normalizeFrame,
  socialLinks,
  starterBoxes,
  starterFooterBoxes,
  type BrandFrame,
  type FrameBg,
  type FrameFooterLook,
  type FrameHeaderLook,
} from "@/lib/cms/newsletter-frame-core";
import { THEMES, normalizeCanvas, renderCanvasEmail, type RenderOpts } from "@/lib/cms/newsletter-canvas-core";
import { saveBrandFrameAction, uploadFrameLogoAction } from "@/app/admin/newsletter/frame/actions";
import { FrameFontSelect, FrameHeaderCanvas } from "./FrameHeaderCanvas";
import { BrandSwatches, type BrandSwatch } from "./BrandSwatches";

/** D298: the brand-kit colours, offered next to every colour picker. */
const BrandCtx = createContext<BrandSwatch[]>([]);

const LABEL = "block text-[0.68rem] font-black uppercase tracking-[0.12em] text-[var(--admin-text-faint)]";
const CARD = "space-y-3 rounded-[var(--admin-radius-lg)] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4";
const SOCIAL_LABEL: Record<(typeof SOCIAL_KEYS)[number], string> = { instagram: "Instagram", facebook: "Facebook", google: "Google", yelp: "Yelp", leafly: "Leafly" };

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className={LABEL}>{label}</span>
      {children}
    </label>
  );
}

function Tick({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex items-center gap-2 text-xs text-[var(--admin-text-muted)]">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-[var(--admin-accent)]" />
      {children}
    </label>
  );
}

function Slider({ label, value, min, max, step = 1, onChange, show }: { label: string; value: number; min: number; max: number; step?: number; onChange: (n: number) => void; show?: string }) {
  return (
    <label className="block space-y-1">
      <span className={LABEL}>{label} ({show ?? `${value} px`})</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[var(--admin-accent)]" />
    </label>
  );
}

function Colour({ value, onChange, auto, label }: { value: string; onChange: (v: string) => void; auto: string; label: string }) {
  const brand = useContext(BrandCtx);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input type="color" value={value || "#808080"} onChange={(e) => onChange(e.target.value)} className="h-9 w-12 cursor-pointer rounded border border-[var(--admin-border)] bg-transparent" aria-label={label} />
      <Button type="button" size="sm" variant={value ? "neutral" : "confirm"} onClick={() => onChange("")}>{auto}</Button>
      <BrandSwatches colors={brand} value={value} onPick={onChange} />
    </div>
  );
}

/** Picture + colour + tint behind the header or the footer. */
function BgFields<T extends FrameBg>({ v, on, mediaChoices, upload, what }: { v: T; on: (p: Partial<FrameBg>) => void; mediaChoices: MediaChoice[]; upload: () => void; what: string }) {
  return (
    <div className="space-y-3 rounded-[var(--admin-radius-md)] border border-dashed border-[var(--admin-border)] p-3">
      <p className="text-xs font-semibold text-[var(--admin-text)]">Background behind the {what}</p>
      <ContentImageField value={v.image} onChange={(url) => on({ image: url })} mediaChoices={mediaChoices} />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="neutral" onClick={upload}>Upload a picture (PNG/JPEG)</Button>
        {v.image ? <Button type="button" size="sm" variant="neutral" onClick={() => on({ image: "" })}>Remove picture</Button> : null}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Row label="Background colour (also shows while the picture loads)">
          <Colour value={v.color} onChange={(c) => on({ color: c })} auto="None" label={`${what} background colour`} />
        </Row>
        {v.image ? (
          <div className="space-y-2">
            <Row label="Tint over the picture">
              <Colour value={v.tint} onChange={(c) => on({ tint: c || "#000000" })} auto="Black" label={`${what} tint colour`} />
            </Row>
            <Slider label="Tint strength" value={v.tintPct} min={0} max={90} onChange={(n) => on({ tintPct: n })} show={`${v.tintPct}%`} />
          </div>
        ) : null}
      </div>
      {v.image ? <p className="text-xs text-[var(--admin-text-faint)]">Most inboxes show it. Outlook for Windows shows the background colour instead, so pick one close to the picture. Use a tint so the words stay readable.</p> : null}
    </div>
  );
}

const PREVIEW_BODY = normalizeCanvas({ subject: "Preview", preheader: "Preview", blocks: [{ id: "gap", type: "spacer", height: 40 }] });

export function BrandFrameEditor({ initial, renderOpts, canEdit, mediaChoices = [], brandColors = [] }: { initial: BrandFrame; renderOpts: RenderOpts; canEdit: boolean; mediaChoices?: MediaChoice[]; brandColors?: BrandSwatch[] }) {
  const [frame, setFrameRaw] = useState<BrandFrame>(initial);
  const [dirty, setDirty] = useState(false);
  const [look, setLook] = useState<"dark" | "light">("dark");
  const [view, setView] = useState<"desktop" | "phone">("desktop");
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  // D295 lesson: a plain busy flag (an async transition holds every screen update).
  const [pending, setPending] = useState(false);
  const [frameH, setFrameH] = useState(700);
  const fileRef = useRef<HTMLInputElement>(null);
  const target = useRef<"logoUrl" | "logoUrlLight" | "headerBg" | "footerBg">("logoUrl");

  const set = (patch: Partial<BrandFrame>) => {
    setFrameRaw((f) => ({ ...f, ...patch }));
    setDirty(true);
  };
  const setHeader = (p: Partial<FrameHeaderLook>) => set({ header: { ...frame.header, ...p } });
  const setFooter = (p: Partial<FrameFooterLook>) => set({ footer: { ...frame.footer, ...p } });
  const clean = useMemo(() => normalizeFrame(frame), [frame]);
  const issue = useMemo(() => (renderOpts.issue?.date ? renderOpts.issue : { number: renderOpts.issue?.number ?? 1, date: new Date().toISOString().slice(0, 10) }), [renderOpts.issue]);
  const html = useMemo(() => renderCanvasEmail({ ...PREVIEW_BODY, theme: look }, { ...renderOpts, frame: clean, issue }), [clean, look, renderOpts, issue]);
  const T = THEMES[look];

  const run = async (job: () => Promise<void>) => {
    setPending(true);
    setMsg(null);
    try {
      await job();
    } catch (e) {
      setMsg({ tone: "err", text: e instanceof Error ? e.message : "Something went wrong." });
    } finally {
      setPending(false);
    }
  };
  const save = () => {
    // D292: the header and footer go on every newsletter; ask before changing it.
    if (!window.confirm("This changes the header and footer on EVERY newsletter from now on (drafts, tests and sends). Only do this for a long-lasting change. Save it?")) return;
    void run(async () => {
      const r = await saveBrandFrameAction(frame);
      if (!r.ok) return setMsg({ tone: "err", text: r.error });
      setFrameRaw(r.frame);
      setDirty(false);
      setMsg({ tone: "ok", text: "Saved. Every newsletter now uses this header and footer (drafts, tests, the Studio's step 5 preview and sends)." });
    });
  };
  const onFile = (file: File | undefined) => {
    if (!file) return;
    void run(async () => {
      const fd = new FormData();
      fd.set("file", file);
      const r = await uploadFrameLogoAction(fd);
      if (!r.ok) return setMsg({ tone: "err", text: r.error });
      const t = target.current;
      if (t === "headerBg") setHeader({ image: r.src });
      else if (t === "footerBg") setFooter({ image: r.src });
      else set({ [t]: r.src, logo: "custom" } as Partial<BrandFrame>);
      setMsg({ tone: "ok", text: "Picture uploaded. Press Save to use it." });
    });
  };
  const pick = (t: typeof target.current) => {
    target.current = t;
    fileRef.current?.click();
  };
  const chooseStyle = (s: BrandFrame["style"]) => {
    // "My design" starts as a copy of the Classic header, as boxes you can move.
    if (s === "custom" && frame.boxes.length === 0) set({ style: s, boxes: starterBoxes(frame), header: { ...frame.header, height: Math.max(frame.header.height, 150) } });
    else set({ style: s });
  };

  // D298: "customize my own footer like I can the header".
  const chooseFooterMode = (m: FrameFooterLook["mode"]) => {
    if (m === "custom" && frame.footerBoxes.length === 0) {
      const fb = starterFooterBoxes(clean, renderOpts);
      set({ footerBoxes: fb, footer: { ...frame.footer, mode: m, height: Math.min(FOOTER_H_MAX, boxesBottom(fb) + 20) } });
    } else setFooter({ mode: m });
  };

  const dis = !canEdit;
  const F = frame.footer;
  const HL = frame.header;
  const footerPreview = {
    socials: socialLinks(clean, renderOpts.siteUrl).map((x) => ({ key: x.key, icon: x.icon })),
    legal: [`${F.businessName || renderOpts.businessName} · ${F.address || renderOpts.address}`, F.receivingText || clean.footer.receivingText],
    unsubscribe: F.unsubscribeText || clean.footer.unsubscribeText,
    fine: F.fineColor || "#8a8a8a",
  };
  const custom = F.mode === "custom";
  return (
    <BrandCtx.Provider value={brandColors}>
    <div className="space-y-4" data-testid="brand-frame-editor">
      <input ref={fileRef} type="file" accept="image/png,image/jpeg" className="hidden" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-[var(--admin-radius-lg)] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-3">
        <Button type="button" variant="save" size="sm" onClick={save} disabled={pending || dis}>{dirty ? "Save header & footer" : "Saved"}</Button>
        <Button type="button" variant="neutral" size="sm" onClick={() => window.confirm("Start over from the Greenway default? (Nothing is saved until you press Save.)") && set(normalizeFrame(null))} disabled={pending || dis}>Reset to Greenway default</Button>
        {dirty ? <span className="text-xs text-[var(--admin-gold)]">Not saved yet</span> : null}
        {pending ? <span className="text-xs text-[var(--admin-text-faint)]">Working…</span> : null}
        {dis ? <span className="text-xs text-[var(--admin-orange)]">View only: the owner or an admin changes the header and footer.</span> : null}
        {msg ? <span role="status" className={`ml-auto rounded-[var(--admin-radius-md)] px-3 py-1 text-xs ${msg.tone === "ok" ? "bg-[var(--admin-accent-soft)] text-[var(--admin-accent)]" : "bg-[var(--admin-orange-soft)] text-[var(--admin-orange)]"}`}>{msg.text}</span> : null}
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <fieldset disabled={dis} className="min-w-0 space-y-4">
          <div className={CARD}>
            <p className="text-sm font-semibold text-[var(--admin-text)]">Header</p>
            <Tick checked={frame.enabled} onChange={(v) => set({ enabled: v })}>Use this header and footer on every newsletter (off = the old plain header)</Tick>
            <Row label="Style">
              <div className="grid gap-2 sm:grid-cols-4">
                {FRAME_ALL_STYLES.map((s) => (
                  <button key={s} type="button" onClick={() => chooseStyle(s)} className={`rounded-[var(--admin-radius-md)] border p-2 text-left text-xs ${frame.style === s ? "border-[var(--admin-accent)] bg-[var(--admin-accent-soft)] text-[var(--admin-text)]" : "border-[var(--admin-border)] text-[var(--admin-text-muted)]"}`}>
                    <span className="block font-semibold">{s === "custom" ? "My design" : s[0].toUpperCase() + s.slice(1)}</span>
                    {FRAME_STYLE_LABEL[s].split(": ")[1]}
                  </button>
                ))}
              </div>
            </Row>
            <div className="grid gap-3 sm:grid-cols-2">
              <Row label="Logo">
                <Select value={frame.logo} onChange={(e) => set({ logo: e.target.value as BrandFrame["logo"] })}>
                  <option value="wordmark">Greenway wordmark (auto light/dark)</option>
                  <option value="custom">My own logo</option>
                  <option value="none">No logo</option>
                </Select>
              </Row>
              {frame.style !== "custom" ? (
                <Row label={`Logo width (${FRAME_LOGO_MIN}-${FRAME_LOGO_MAX} px)`}>
                  <Input type="number" min={FRAME_LOGO_MIN} max={FRAME_LOGO_MAX} value={frame.logoWidth} onChange={(e) => set({ logoWidth: Number(e.target.value) })} />
                </Row>
              ) : null}
            </div>
            {frame.logo === "custom" ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <Row label="Logo for dark emails (light artwork)">
                  <div className="flex gap-2">
                    <Input value={frame.logoUrl} onChange={(e) => set({ logoUrl: e.target.value })} placeholder="https://…png" />
                    <Button type="button" size="sm" variant="neutral" onClick={() => pick("logoUrl")}>Upload</Button>
                  </div>
                </Row>
                <Row label="Logo for light emails (dark artwork, optional)">
                  <div className="flex gap-2">
                    <Input value={frame.logoUrlLight} onChange={(e) => set({ logoUrlLight: e.target.value })} placeholder="https://…png" />
                    <Button type="button" size="sm" variant="neutral" onClick={() => pick("logoUrlLight")}>Upload</Button>
                  </div>
                </Row>
              </div>
            ) : null}

            {frame.style === "custom" ? (
              <>
                <FrameHeaderCanvas
                  part="header"
                  boxes={frame.boxes}
                  height={HL.height}
                  maxH={HEADER_H_MAX}
                  bg={HL}
                  setBoxes={(boxes, h) => set({ boxes, ...(h ? { header: { ...frame.header, height: h } } : {}) })}
                  setHeight={(h) => setHeader({ height: h })}
                  look={{ card: T.card, text: T.text, muted: T.muted }}
                  logoSrc={frameLogoSrc(frame.logo === "none" ? { ...frame, logo: "wordmark" } : frame, look, renderOpts.siteUrl)}
                  meta={issueLine(clean, issue)}
                  brandColors={brandColors}
                  disabled={dis}
                />
                <Button type="button" size="sm" variant="neutral" onClick={() => window.confirm("Replace your boxes with a fresh copy of the Classic header?") && set({ boxes: starterBoxes(frame) })}>Start again from the Classic layout</Button>
              </>
            ) : (
              <>
                <Row label={`Newsletter title (${frame.title.length}/${FRAME_TITLE_MAX})`}>
                  <Input value={frame.title} maxLength={FRAME_TITLE_MAX} onChange={(e) => set({ title: e.target.value })} placeholder="The Greenway Weekly" />
                </Row>
                <Row label={`Tagline (${frame.tagline.length}/${FRAME_TAGLINE_MAX}; blank = none)`}>
                  <Input value={frame.tagline} maxLength={FRAME_TAGLINE_MAX} onChange={(e) => set({ tagline: e.target.value })} />
                </Row>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Slider label="Space above" value={HL.padTop} min={0} max={80} onChange={(n) => setHeader({ padTop: n })} />
                  <Slider label="Space between lines" value={HL.gap} min={0} max={40} onChange={(n) => setHeader({ gap: n })} />
                  <Slider label="Space below" value={HL.padBottom} min={0} max={80} onChange={(n) => setHeader({ padBottom: n })} />
                </div>
              </>
            )}
            <div className="grid gap-3 sm:grid-cols-3">
              <Tick checked={frame.showIssue} onChange={(v) => set({ showIssue: v })}>Issue number</Tick>
              <Tick checked={frame.showDate} onChange={(v) => set({ showDate: v })}>Date</Tick>
              <Row label="Issues before the app">
                <Input type="number" min={0} max={9999} value={frame.issueOffset} onChange={(e) => set({ issueOffset: Number(e.target.value) })} />
              </Row>
            </div>
            <Row label="Accent colour (rules, the Bold band, the 21+ badge)">
              <Colour value={frame.accent} onChange={(c) => set({ accent: c })} auto="Look's green" label="Accent colour" />
            </Row>
            <BgFields v={HL} on={(p) => setHeader(p)} mediaChoices={mediaChoices} upload={() => pick("headerBg")} what="header" />
          </div>

          <div className={CARD}>
            <p className="text-sm font-semibold text-[var(--admin-text)]">Footer</p>
            <Row label="Footer style">
              <div className="grid gap-2 sm:grid-cols-2">
                {(["standard", "custom"] as const).map((m) => (
                  <button key={m} type="button" onClick={() => chooseFooterMode(m)} className={`rounded-[var(--admin-radius-md)] border p-2 text-left text-xs ${F.mode === m ? "border-[var(--admin-accent)] bg-[var(--admin-accent-soft)] text-[var(--admin-text)]" : "border-[var(--admin-border)] text-[var(--admin-text-muted)]"}`}>
                    <span className="block font-semibold">{m === "standard" ? "Standard" : "My design"}</span>
                    {m === "standard" ? "Stacked and centred, set with the controls below" : "Boxes you drag, resize and style, like the header"}
                  </button>
                ))}
              </div>
            </Row>
            <Row label="Social icons">
              <div className="flex flex-wrap gap-3">
                {SOCIAL_KEYS.map((k) => (
                  <Tick key={k} checked={frame.social[k]} onChange={(v) => set({ social: { ...frame.social, [k]: v } })}>{SOCIAL_LABEL[k]}</Tick>
                ))}
              </div>
            </Row>
            <div className="flex flex-wrap gap-4">
              <Tick checked={frame.showAddress} onChange={(v) => set({ showAddress: v })}>Address</Tick>
              <Tick checked={frame.showHours} onChange={(v) => set({ showHours: v })}>Hours</Tick>
              <Tick checked={frame.showPhone} onChange={(v) => set({ showPhone: v })}>Phone</Tick>
              <Tick checked={frame.showAgeBadge} onChange={(v) => set({ showAgeBadge: v })}>21+ badge</Tick>
            </div>
            <p className="text-xs text-[var(--admin-text-faint)]">Wording: leave a box blank to use the store&apos;s own details.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Row label="Address"><Input value={F.address} maxLength={160} onChange={(e) => setFooter({ address: e.target.value })} placeholder={renderOpts.address} /></Row>
              <Row label="Hours"><Input value={F.hours} maxLength={160} onChange={(e) => setFooter({ hours: e.target.value })} placeholder={renderOpts.hours} /></Row>
              <Row label="Phone"><Input value={F.phone} maxLength={40} onChange={(e) => setFooter({ phone: e.target.value })} placeholder={renderOpts.phone ?? ""} /></Row>
              <Row label="21+ badge words"><Input value={F.badgeText} maxLength={30} onChange={(e) => setFooter({ badgeText: e.target.value })} placeholder="21+ ONLY" /></Row>
              <Row label="Business name (small print)"><Input value={F.businessName} maxLength={80} onChange={(e) => setFooter({ businessName: e.target.value })} placeholder={renderOpts.businessName} /></Row>
              <Row label="Unsubscribe link words"><Input value={F.unsubscribeText} maxLength={60} onChange={(e) => setFooter({ unsubscribeText: e.target.value })} placeholder="Unsubscribe from these emails" /></Row>
            </div>
            <Row label="Why they get it (required; blank = the standard line)">
              <Input value={F.receivingText} maxLength={200} onChange={(e) => setFooter({ receivingText: e.target.value })} placeholder="You're receiving this because you joined the Greenway loyalty program." />
            </Row>
            <Row label={`Footer note (optional, ${frame.footerNote.length}/${FRAME_NOTE_MAX}; Enter = new line)`}>
              <Textarea rows={2} maxLength={FRAME_NOTE_MAX} value={frame.footerNote} onChange={(e) => set({ footerNote: e.target.value })} placeholder="e.g. Cash and debit accepted. ATM on site." />
            </Row>

            {custom ? (
              <>
                <p className="pt-1 text-xs font-semibold text-[var(--admin-text)]">Your footer design</p>
                <p className="text-xs text-[var(--admin-text-faint)]">The wording above fills the small-print box (name, address, why they get it, unsubscribe). Address, hours, phone and the badge are ordinary text boxes here: edit them on the canvas.</p>
                <FrameHeaderCanvas
                  part="footer"
                  boxes={frame.footerBoxes}
                  height={F.height}
                  maxH={FOOTER_H_MAX}
                  bg={F}
                  setBoxes={(footerBoxes, h) => set({ footerBoxes, ...(h ? { footer: { ...frame.footer, height: h } } : {}) })}
                  setHeight={(h) => setFooter({ height: h })}
                  look={{ card: T.card, text: T.text, muted: T.muted }}
                  logoSrc={frameLogoSrc(frame.logo === "none" ? { ...frame, logo: "wordmark" } : frame, look, renderOpts.siteUrl)}
                  footer={footerPreview}
                  brandColors={brandColors}
                  disabled={dis}
                />
                <div className="flex flex-wrap items-center gap-3">
                  <Button type="button" size="sm" variant="neutral" onClick={() => { if (window.confirm("Replace your footer boxes with a fresh copy of the standard footer?")) { const fb = starterFooterBoxes(clean, renderOpts); set({ footerBoxes: fb, footer: { ...frame.footer, height: Math.min(FOOTER_H_MAX, boxesBottom(fb) + 20) } }); } }}>Start again from the standard footer</Button>
                  <Tick checked={F.border} onChange={(v) => setFooter({ border: v })}>Thin line above the footer</Tick>
                </div>
              </>
            ) : (
            <>
            <p className="pt-1 text-xs font-semibold text-[var(--admin-text)]">Look and spacing</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <Row label="Font">
                <FrameFontSelect value={F.font} onChange={(v) => setFooter({ font: v })} />
              </Row>
              <Row label="Text size (11-16 px)"><Input type="number" min={11} max={16} value={F.size} onChange={(e) => setFooter({ size: Number(e.target.value) })} /></Row>
              <Row label="Line up">
                <div className="flex gap-2">
                  {(["center", "left"] as const).map((a) => <Button key={a} type="button" size="sm" variant={F.align === a ? "confirm" : "neutral"} onClick={() => setFooter({ align: a })}>{a === "center" ? "Centre" : "Left"}</Button>)}
                </div>
              </Row>
              <Row label="Text colour"><Colour value={F.textColor} onChange={(c) => setFooter({ textColor: c })} auto="Grey" label="Footer text colour" /></Row>
              <Row label="Warnings & small print colour"><Colour value={F.fineColor} onChange={(c) => setFooter({ fineColor: c })} auto="Grey" label="Small print colour" /></Row>
              <div className="flex items-end"><Tick checked={F.border} onChange={(v) => setFooter({ border: v })}>Thin line above the footer</Tick></div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Slider label="Space between lines" value={F.lineHeight} min={100} max={250} step={5} onChange={(n) => setFooter({ lineHeight: n })} show={(F.lineHeight / 100).toFixed(2)} />
              <Slider label="Space between groups" value={F.gap} min={0} max={40} onChange={(n) => setFooter({ gap: n })} />
              <Slider label="Space above" value={F.padTop} min={0} max={120} onChange={(n) => setFooter({ padTop: n })} />
              <Slider label="Space below" value={F.padBottom} min={0} max={120} onChange={(n) => setFooter({ padBottom: n })} />
              <Slider label="Side margins" value={F.padX} min={0} max={80} onChange={(n) => setFooter({ padX: n })} />
            </div>
            </>
            )}
            <BgFields v={F} on={(p) => setFooter(p)} mediaChoices={mediaChoices} upload={() => pick("footerBg")} what="footer" />
            <p className="rounded-[var(--admin-radius-md)] border border-dashed border-[var(--admin-border)] px-3 py-2 text-xs text-[var(--admin-text-faint)]">
              Always printed, whatever you pick: the four required warnings (WAC 314-55-155(7)), why they get the email and the unsubscribe link. You choose their colour and spacing; the law fixes the words.
            </p>
          </div>
        </fieldset>

        <div className="min-w-0 space-y-2 xl:sticky xl:top-20 xl:self-start">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-semibold text-[var(--admin-text)]">Preview (the real email: header, then footer)</p>
            <span className="ml-auto" />
            {(["dark", "light"] as const).map((l) => (
              <Button key={l} type="button" size="sm" variant={look === l ? "confirm" : "neutral"} onClick={() => setLook(l)}>{l === "dark" ? "Dark look" : "Light look"}</Button>
            ))}
            {(["desktop", "phone"] as const).map((v) => (
              <Button key={v} type="button" size="sm" variant={view === v ? "confirm" : "neutral"} onClick={() => setView(v)}>{v === "desktop" ? "Desktop" : "Phone"}</Button>
            ))}
          </div>
          <p className="text-xs text-[var(--admin-text-faint)]">Your newsletter&apos;s sections go in the gap between them. After you press Save, the Studio&apos;s step 5 preview shows exactly this.</p>
          <div className="flex justify-center overflow-auto rounded-[var(--admin-radius-lg)] border border-[var(--admin-border)] bg-[var(--admin-surface-2,#111)] p-3" style={{ maxHeight: "calc(100vh - 140px)" }}>
            <iframe
              title="Header and footer preview"
              sandbox="allow-same-origin"
              srcDoc={html}
              onLoad={(e) => {
                const d = e.currentTarget.contentDocument;
                if (d) setFrameH(Math.max(300, d.documentElement.scrollHeight + 4));
              }}
              className="rounded-[var(--admin-radius-md)] border-0 bg-white"
              style={{ width: view === "phone" ? 375 : "100%", maxWidth: 680, height: frameH }}
            />
          </div>
        </div>
      </div>
    </div>
    </BrandCtx.Provider>
  );
}
