"use client";

/**
 * R41 S2 — Banner Studio (bible PART 5.6). Controlled component: the parent
 * (SectionCard, later the Specials / page editors) owns the design and saves
 * it through its existing form (settings_json → normalizeDesign on the server).
 *
 * Layout: device toggle + undo/redo on top, the live canvas, then tabs:
 * Text · Buttons · Picture · Checks.
 *
 * Undo/redo: rapid changes (a drag fires many updates) are grouped into one
 * history step when they arrive within 600 ms of each other, so a single
 * Ctrl+Z puts a dragged box back where it started.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/admin/ux";
import { type BannerDesign, type DesignBind, type DesignDevice } from "@/lib/cms/banner-design-core";
import type { MediaChoice } from "@/components/admin/ContentImageField";
import { StudioCanvas, type StudioSelection } from "./StudioCanvas";
import { TextBoxPanel } from "./TextBoxPanel";
import { ButtonPanel } from "./ButtonPanel";
import { ImagePanel } from "./ImagePanel";
import { WarningsPanel } from "./WarningsPanel";
import { WidthBar } from "./WidthBar";
import { PrintInfo } from "./PrintInfo";
import { PrintFontFaces } from "@/components/admin/print-studio/PrintTypeFields";
import { checkAllWidths } from "@/lib/cms/studio-drift-core";
import { ScaleSwitch } from "./ScaleSwitch";
import { useStudioSiteFonts } from "./StudioSiteFonts";
import { ShapePanel } from "./ShapePanel";
import { SmokePanel } from "./SmokePanel";
import { AnimPanel } from "./AnimPanel";
import { AnimatePanel } from "./AnimatePanel";
import { IntroFields } from "./IntroFields";
import { LayersPanel } from "./LayersPanel";
import { CustomFontFaces } from "@/components/admin/fonts/CustomFontUpload";
import { ArrangeBar } from "./ArrangeBar";
import { KeySheet, StepStrip, Tip, TourStrip, useStudioHelp } from "./StudioHelp";
import { CONTROL_HELP, STEP_TAB, TAB_HELP, makeBannerSteps, type StepId } from "@/lib/cms/studio-help-core";
import { useStudioDock, type DockSize } from "./useStudioDock";
import { toggleRef, type ItemRef } from "@/lib/cms/banner-arrange-core";
import type { PickerPost } from "./LinkPicker";
import { useStudioAi } from "./StudioAi";
import { PrintWorkspace, type WsTab } from "./PrintWorkspace";
import { ZoomViewport } from "./ZoomViewport";
import { PicturesPanel } from "./PicturesPanel";

type Tab = "text" | "buttons" | "shapes" | "anims" | "animate" | "smoke" | "layers" | "picture" | "pictures" | "checks";
const HISTORY_MAX = 60;
const GROUP_MS = 600;
// D263 S11: the Print Studio's left rail (wide = the panel opens wider in Auto width).
const PRINT_TABS: WsTab[] = [
  { id: "text", icon: "✏️", label: "Text" },
  { id: "picture", icon: "🖼", label: "Picture", title: "Background picture & shade", wide: true },
  { id: "pictures", icon: "🧩", label: "Images", title: "Images on the canvas (move, resize, layer, AI)", wide: true },
  { id: "shapes", icon: "◆", label: "Shapes", title: "Shapes, icons & QR", wide: true },
  { id: "smoke", icon: "💨", label: "Smoke", title: "Smoke & fog", wide: true },
  { id: "buttons", icon: "🔘", label: "Buttons" },
  { id: "layers", icon: "☰", label: "Layers" },
  { id: "checks", icon: "✓", label: "Checks" },
];
// D293: Newsletter Studio uses the same workspace, plus the motion tabs (emails can move).
const EMAIL_TABS: WsTab[] = [
  ...PRINT_TABS.slice(0, 5),
  { id: "anims", icon: "🎞️", label: "Lottie", title: "Lottie & Rive animations", wide: true },
  { id: "animate", icon: "✨", label: "Animate", title: "Entrances & motion", wide: true },
  ...PRINT_TABS.slice(5),
];

export function BannerStudio({
  design,
  onChange,
  legacy,
  imageSrc,
  imageAlt,
  posts,
  mediaChoices,
  onLegacyEdit,
  printViewFt = 3,
  onBackground,
  workspace = false,
  tools: extraTools,
}: {
  /** D293: lay out like Print Studio (left rail + big zoom canvas) without print mode. */
  workspace?: boolean;
  /** D293: extra controls at the start of the canvas toolbar. */
  tools?: React.ReactNode;
  /** D271: Print Studio — set the full-canvas background picture from the Images tab. */
  onBackground?: (url: string) => void;
  /** D263: Print Studio reading distance (ft) for QR size checks. */
  printViewFt?: number;
  design: BannerDesign;
  onChange: (d: BannerDesign) => void;
  legacy: { eyebrow?: string; title?: string; subtitle?: string };
  imageSrc: string;
  imageAlt: string;
  posts: PickerPost[];
  /** R42 Q4: media library choices for the optional phone picture. */
  mediaChoices?: MediaChoice[];
  /** R53: double-click editing of a bound box writes the banner's own field (omit = bound boxes not inline-editable). */
  onLegacyEdit?: (bind: NonNullable<DesignBind>, text: string) => void;
}) {
  const [device, setDevice] = useState<DesignDevice>("desktop");
  const [width, setWidth] = useState<number | null>(null); // D234 C-2: null = reference size
  // R53: one picture per banner (the R42 phone picture was removed).
  const deviceSrc = imageSrc;
  const [tab, setTab] = useState<Tab>("text");
  const [replayKey, setReplayKey] = useState(0);
  // R59: entrance controls anywhere in the Studio ask for a replay via this event.
  // R63: every replay also acts out hover + click effects for a moment.
  const [demo, setDemo] = useState(false);
  const demoT = useRef(0);
  const replay = useCallback(() => {
    setReplayKey((k) => k + 1);
    setDemo(true);
    window.clearTimeout(demoT.current);
    demoT.current = window.setTimeout(() => setDemo(false), 1900);
  }, []);
  useEffect(() => {
    window.addEventListener("gw-studio-replay", replay);
    return () => window.removeEventListener("gw-studio-replay", replay);
  }, [replay]);
  // R65: the canvas dock follows the scroll (see useStudioDock).
  const { follow, saveFollow, dockSize, saveDock, dockTop, canvasMaxH } = useStudioDock();
  const [selection, setSelection] = useState<StudioSelection>(null);
  // R56: shift-click group (2+ items); empty = single selection only.
  const [group, setGroup] = useState<ItemRef[]>([]);
  const [pendingDelete, setPendingDelete] = useState<NonNullable<StudioSelection> | null>(null);
  const past = useRef<BannerDesign[]>([]);
  const future = useRef<BannerDesign[]>([]);
  const lastPush = useRef(0);
  const [counts, setCounts] = useState({ undo: 0, redo: 0 });
  const sync = useCallback(() => setCounts({ undo: past.current.length, redo: future.current.length }), []);
  const rootRef = useRef<HTMLDivElement>(null);

  const change = useCallback(
    (next: BannerDesign) => {
      const now = Date.now();
      if (now - lastPush.current > GROUP_MS) {
        past.current = [...past.current, design].slice(-HISTORY_MAX);
        future.current = [];
      }
      lastPush.current = now;
      onChange(next);
      sync();
    },
    [design, onChange, sync],
  );

  const undo = useCallback(() => {
    const prev = past.current[past.current.length - 1];
    if (!prev) return;
    past.current = past.current.slice(0, -1);
    future.current = [design, ...future.current].slice(0, HISTORY_MAX);
    lastPush.current = 0;
    onChange(prev);
    sync();
  }, [design, onChange, sync]);

  const redo = useCallback(() => {
    const nxt = future.current[0];
    if (!nxt) return;
    future.current = future.current.slice(1);
    past.current = [...past.current, design].slice(-HISTORY_MAX);
    lastPush.current = 0;
    onChange(nxt);
    sync();
  }, [design, onChange, sync]);

  // Ctrl/Cmd+Z, Ctrl+Shift+Z / Ctrl+Y — only while focus is inside the studio
  // and not while typing in a text field (the browser's own text undo wins there).
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select") || t.isContentEditable) return;
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if ((k === "z" && e.shiftKey) || k === "y") {
        e.preventDefault();
        redo();
      }
    };
    el.addEventListener("keydown", onKey);
    return () => el.removeEventListener("keydown", onKey);
  }, [undo, redo]);

  function toggle(r: ItemRef) {
    const base = group.length ? group : selection ? [selection] : [];
    const next = toggleRef(base, r);
    if (next.length > 1) {
      setGroup(next);
      setSelection(next[next.length - 1]!);
    } else {
      setGroup([]);
      setSelection(next[0] ?? null);
    }
  }

  function selectMany(refs: ItemRef[]) {
    if (refs.length > 1) {
      setGroup(refs);
      setSelection(refs[0]!);
    } else select(refs[0] ?? null);
  }

  function select(s: StudioSelection) {
    setGroup([]);
    setSelection(s);
    if (s?.target === "box" && tab !== "text") setTab("text");
    if (s?.target === "button" && tab !== "buttons") setTab("buttons");
    // R55: shapes open their own tab (unless the owner is working in Layers).
    // R60: Lottie / Rive layers open the 🎞️ Animations tab.
    const kind = s?.target === "element" ? design.elements?.find((e) => e.id === s.id)?.kind : undefined;
    const isAnim = kind === "anim";
    // D271: placed images open the 🧩 Images tab.
    if (kind === "image" && tab !== "layers") {
      if (tab !== "pictures") setTab("pictures");
      return;
    }
    if (s?.target === "element" && tab !== "layers") {
      if (isAnim && tab !== "anims") setTab("anims");
      if (!isAnim && tab !== "shapes") setTab("shapes");
    }
  }

  function confirmDelete() {
    const s = pendingDelete;
    setPendingDelete(null);
    if (!s) return;
    const order = design.order?.filter((id) => id !== s.id);
    const rest = { ...design, ...(design.order ? { order: order?.length ? order : undefined } : {}) };
    if (s.target === "box") change({ ...rest, boxes: design.boxes.filter((b) => b.id !== s.id) });
    else if (s.target === "element") change({ ...rest, elements: (design.elements ?? []).filter((e) => e.id !== s.id) });
    else change({ ...rest, buttons: design.buttons.filter((b) => b.id !== s.id) });
    setSelection(null);
  }

  function resetPhone() {
    change({
      ...design,
      image: { ...design.image, focusXMobile: null, focusYMobile: null },
      boxes: design.boxes.map((b) => ({ ...b, mx: null, my: null, mw: null })),
      buttons: design.buttons.map((b) => ({ ...b, mx: null, my: null })),
      ...(design.elements ? { elements: design.elements.map((e) => ({ ...e, mx: null, my: null, mw: null, mh: null })) } : {}),
    });
  }

  const hasPhoneOverrides =
    design.image.focusXMobile !== null ||
    design.image.focusYMobile !== null ||
    design.boxes.some((b) => b.mx !== null || b.my !== null || b.mw !== null) ||
    design.buttons.some((b) => b.mx !== null || b.my !== null) ||
    (design.elements ?? []).some((e) => e.mx !== null || e.my !== null || e.mw !== null || e.mh !== null);

  const siteFonts = useStudioSiteFonts();
  const warnCount = checkAllWidths(design, legacy, siteFonts).length; // D234 C-4: every width
  // D234 C-6: "?" sheet, tour strip, "Make a banner" steps.
  const help = useStudioHelp(rootRef, device);
  const steps = makeBannerSteps({ design, legacy, imageSrc: deviceSrc, seenPhone: help.seenPhone, warnCount });
  const goStep = (id: StepId) => {
    const t = STEP_TAB[id];
    if (t) setTab(t);
    else if (id === "phone") {
      setDevice("mobile");
      setWidth(null);
    } else rootRef.current?.scrollIntoView({ block: "end", behavior: "smooth" }); // publish: the editor's buttons sit below the studio
  };
  const printing = !!design.frame.print;
  // R41 S8: AI suggestion (drafts only — Apply changes unsaved studio state).
  const studioAi = useStudioAi({ design, imageSrc, legacy, device, setDevice, change });
  const tabBtn = (id: Exclude<Tab, "pictures">, label: string) => (
    <Tip key={id} text={TAB_HELP[id]}>
      <button
        type="button"
        role="tab"
        aria-selected={tab === id}
        onClick={() => setTab(id)}
        className={
          tab === id
            ? "rounded-t-md border-b-2 border-[var(--admin-accent)] px-3 py-1.5 text-xs font-bold text-white"
            : "rounded-t-md px-3 py-1.5 text-xs text-white/60 hover:text-white"
        }
      >
        {label}
      </button>
    </Tip>
  );

  const canvasAt = (zoomScale?: number) => (
    <StudioCanvas
      ghost={studioAi.ghost}
      design={design}
      device={device}
      legacy={legacy}
      imageSrc={deviceSrc}
      imageAlt={imageAlt}
      selection={selection}
      onSelect={select}
      onChange={change}
      onRequestDelete={setPendingDelete}
      onLegacyEdit={onLegacyEdit}
      group={group}
      onToggle={toggle}
      replayKey={replayKey}
      maxH={canvasMaxH}
      width={width}
      zoomScale={zoomScale}
    />
  );
  const arrangeEl = (
    <ArrangeBar
      design={design}
      device={device}
      refs={group.length > 1 ? group : selection ? [selection] : []}
      rootRef={rootRef}
      legacy={legacy}
      onChange={change}
      onSelectMany={selectMany}
    />
  );
  const panelEl = (
    <>
      {tab === "text" ? (
        <TextBoxPanel imageSrc={deviceSrc} design={design} device={device} legacy={legacy} selection={selection} onSelect={select} onChange={change} onRequestDelete={setPendingDelete} />
      ) : tab === "buttons" ? (
        <ButtonPanel design={design} device={device} posts={posts} selection={selection} onSelect={select} onChange={change} onRequestDelete={setPendingDelete} />
      ) : tab === "shapes" ? (
        <ShapePanel printViewFt={printViewFt} design={design} device={device} selection={selection} onSelect={select} onChange={change} onRequestDelete={setPendingDelete} />
      ) : tab === "anims" ? (
        <AnimPanel design={design} device={device} selection={selection} onSelect={select} onChange={change} onRequestDelete={setPendingDelete} />
      ) : tab === "animate" ? (
        <AnimatePanel design={design} onChange={change} onSelect={select}>
          <IntroFields design={design} onChange={change} mediaChoices={mediaChoices} />
        </AnimatePanel>
      ) : tab === "smoke" ? (
        <SmokePanel design={design} device={device} imageSrc={deviceSrc} onChange={change} onReplay={replay} mediaChoices={mediaChoices} />
      ) : tab === "layers" ? (
        <LayersPanel design={design} legacy={legacy} selection={selection} onSelect={select} onChange={change} />
      ) : tab === "pictures" ? (
        <PicturesPanel design={design} imageSrc={deviceSrc} printViewFt={printViewFt} selection={selection} mediaChoices={mediaChoices} onSelect={select} onChange={change} onRequestDelete={setPendingDelete} onBackground={onBackground} />
      ) : tab === "picture" ? (
        <ImagePanel design={design} device={device} imageSrc={deviceSrc} onChange={change} mediaChoices={mediaChoices} />
      ) : (
        <WarningsPanel design={design} legacy={legacy} onSelect={select} />
      )}
    </>
  );
  const dialogs = (
    <>
      <KeySheet mode={help.sheet} onMode={help.setSheet} onClose={() => help.setSheet(false)} onGo={goStep} />
      <ConfirmDialog
        open={!!pendingDelete}
        title={pendingDelete?.target === "button" ? "Delete this button?" : pendingDelete?.target === "element" ? (design.elements?.find((e) => e.id === pendingDelete.id)?.kind === "anim" ? "Delete this animation?" : design.elements?.find((e) => e.id === pendingDelete.id)?.kind === "image" ? "Delete this image?" : "Delete this shape or icon?") : "Delete this text box?"}
        description="You can bring it back with Undo until you leave the page."
        confirmLabel="Delete"
        tone="danger"
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </>
  );
  const undoRedo = (
    <>
      <button type="button" onClick={undo} disabled={!counts.undo} className="rounded-full bg-white/10 px-3 py-1 text-xs text-white/80 hover:bg-white/20 disabled:opacity-30" title="Undo (Ctrl+Z)">
        ↶ Undo
      </button>
      <button type="button" onClick={redo} disabled={!counts.redo} className="rounded-full bg-white/10 px-3 py-1 text-xs text-white/80 hover:bg-white/20 disabled:opacity-30" title="Redo (Ctrl+Shift+Z)">
        ↷ Redo
      </button>
    </>
  );
  // D263 S11: Print Studio — left rail + scrolling settings panel, big zoomable canvas.
  if (printing || workspace)
    return (
      <div ref={rootRef} className="space-y-2">
        <CustomFontFaces />
        <PrintFontFaces design={design} />
        <TourStrip visible={help.tour} onStart={() => help.setSheet("tour")} onDismiss={help.dismissTour} />
        <PrintWorkspace
          headerTop={dockTop}
          tabs={(printing ? PRINT_TABS : EMAIL_TABS).map((t) => (t.id === "checks" && warnCount ? { ...t, badge: warnCount } : t))}
          tab={tab}
          onTab={(t) => setTab(t as Tab)}
          panel={tab === "picture" ? <div className="space-y-3">{studioAi.box}{panelEl}</div> : panelEl}
          footer={<button type="button" onClick={() => help.setSheet("keys")} title={CONTROL_HELP.keys} className="rounded-md px-1 py-1.5 text-[0.65rem] text-white/60 hover:bg-white/10 hover:text-white">? Keys</button>}
          viewport={
            <ZoomViewport
              design={design}
              device={device}
              refs={group.length > 1 ? group : selection ? [selection] : []}
              scopeRef={rootRef}
              onBlank={() => select(null)}
              canvas={canvasAt}
              tools={
                printing ? (
                  <>
                    <PrintInfo print={design.frame.print!} />
                    {undoRedo}
                  </>
                ) : (
                  <>
                    {extraTools}
                    {undoRedo}
                    <button type="button" onClick={replay} className="rounded-full bg-amber-500/90 px-3 py-1 text-xs font-bold text-black hover:bg-amber-400" title="Replay all motion, entrances and smoke on the canvas">
                      ▶ Replay
                    </button>
                  </>
                )
              }
              arrange={arrangeEl}
              actualWidthPx={printing ? undefined : 600}
            />
          }
        />
        {dialogs}
      </div>
    );

  return (
    <div ref={rootRef} className="space-y-3">
      <CustomFontFaces />
      {design.frame.print ? <PrintFontFaces design={design} /> : null}
      <TourStrip visible={help.tour} onStart={() => help.setSheet("tour")} onDismiss={help.dismissTour} />
      <StepStrip steps={steps} onGo={goStep} />
      {studioAi.box}

      {/* R65: the dock — toolbar, canvas, Replay and Arrange follow the scroll. */}
      <div
        className={follow ? "sticky z-30 -mx-2 space-y-2 rounded-lg border border-white/10 bg-[var(--admin-canvas)]/95 px-2 py-2 shadow-[0_8px_24px_rgba(0,0,0,0.45)] backdrop-blur" : "space-y-3"}
        style={follow ? { top: dockTop + 8 } : undefined}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          {printing ? <PrintInfo print={design.frame.print!} /> : <div role="radiogroup" aria-label="Preview size" className="flex gap-1">
            {(["desktop", "mobile"] as DesignDevice[]).map((d) => (
              <Tip key={d} text={CONTROL_HELP[d]}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={device === d}
                  onClick={() => {
                    setDevice(d);
                    setWidth(null);
                  }}
                  className={
                    device === d
                      ? "rounded-full bg-[var(--admin-accent)] px-3 py-1 text-xs font-bold text-black"
                      : "rounded-full bg-white/10 px-3 py-1 text-xs text-white/75 hover:bg-white/20"
                  }
                >
                  {d === "desktop" ? "🖥 Computer" : "📱 Phone"}
                </button>
              </Tip>
            ))}
          </div>}
          <div className="flex flex-wrap items-center gap-1">
            {/* R63: one-tap replay of every motion/smoke/entrance on the canvas (R65: lives in the dock so it follows too). */}
            {printing ? null : <button type="button" onClick={replay} className="rounded-full bg-amber-500/90 px-3 py-1 text-xs font-bold text-black hover:bg-amber-400" title="Replay all motion, entrances and smoke on the canvas">▶ Replay</button>}
            <button
              type="button"
              onClick={() => saveFollow(!follow)}
              aria-pressed={follow}
              className={follow ? "rounded-full bg-[var(--admin-accent)]/25 px-3 py-1 text-xs font-semibold text-[var(--admin-accent)]" : "rounded-full bg-white/10 px-3 py-1 text-xs text-white/75 hover:bg-white/20"}
              title="Keep the canvas on screen while you scroll through the settings below"
            >
              📌 {follow ? "Following scroll" : "Follow scroll"}
            </button>
            {follow ? (
              <select
                aria-label="Canvas size while following"
                value={dockSize}
                onChange={(e) => saveDock(e.target.value as DockSize)}
                className="rounded-full border border-white/15 bg-black/40 px-2 py-1 text-xs text-white/80"
              >
                <option value="s">Small</option>
                <option value="m">Medium</option>
                <option value="l">Large</option>
              </select>
            ) : null}
            {undoRedo}
          </div>
        </div>

        {printing ? null : <><WidthBar
          width={width}
          device={device}
          card={!!design.frame.card}
          onWidth={(w, d) => {
            setWidth(w);
            setDevice(d);
          }}
        />
        <ScaleSwitch design={design} imageSrc={deviceSrc} imageAlt={imageAlt} legacy={legacy} onChange={change} /></>}

        {device === "mobile" ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-[var(--admin-orange)]/12 px-3 py-1.5 text-xs text-[var(--admin-orange)]">
            <span>📱 Phone layout: moves and sizes here only change how the banner looks on phones.</span>
            {hasPhoneOverrides ? (
              <button type="button" className="underline" onClick={resetPhone}>
                Reset phone layout
              </button>
            ) : null}
          </div>
        ) : null}

        <div className={`rounded-lg bg-black/40 p-2${demo ? " gw-demo" : ""}`}>
          {canvasAt()}
        </div>
        {arrangeEl}
      </div>
      <p className="flex flex-wrap items-center gap-2 text-[0.7rem] text-white/45">
        Drag to move · double-click text to type · click an item, then arrow keys nudge it · Ctrl/⌘+Z undo · Delete removes.
        <Tip text={CONTROL_HELP.keys}>
          <button type="button" onClick={() => help.setSheet("keys")} className="rounded-full bg-white/10 px-2 py-0.5 text-white/80 hover:bg-white/20">
            ? All keys & tour
          </button>
        </Tip>
      </p>

      <div role="tablist" className="flex flex-wrap gap-1 border-b border-white/10">
        {tabBtn("text", "✏️ Text")}
        {tabBtn("buttons", "🔘 Buttons")}
        {tabBtn("shapes", "◆ Shapes & icons")}
        {printing ? null : tabBtn("anims", "🎞️ Lottie & Rive")}
        {printing ? null : tabBtn("animate", "✨ Animate")}
        {tabBtn("smoke", "💨 Smoke & fog")}
        {tabBtn("layers", "☰ Layers")}
        {tabBtn("picture", "🖼 Picture & shade")}
        {tabBtn("checks", warnCount ? `⚠️ Checks (${warnCount})` : "✓ Checks")}
      </div>
      <div role="tabpanel">{panelEl}</div>

      {dialogs}
    </div>
  );
}

export default BannerStudio;
