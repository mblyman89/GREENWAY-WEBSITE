"use client";

/**
 * D290 - QR Label Studio: the label printing command center.
 *
 * Free-form designer on a real Brother roll: QR codes in 12 shapes (pot
 * leaves included), eye styles, your logo in the middle or behind a
 * transparent code, text you can rotate to any angle or bend on an arc,
 * pictures, shapes and Code 128. Drag to move, corner handle to resize, round
 * handle to rotate (Shift = 15 deg steps), arrow keys to nudge, undo/redo,
 * align, layers, snap grid. A live scan check reads every QR off the exact
 * printer-dot image with a phone-style decoder and grades it. Batch numbers
 * and pasted rows. Prints straight to the Brother (D289) or via the browser.
 * Downloads: label PNG/SVG, transparent QR PNG/SVG. Designs save in this
 * browser (and export/import as files) - no new database table.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type KeyboardEvent as RKeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { Badge, Button, type BadgeTone } from "@/components/admin/ui";
import { useToast } from "@/components/admin/ux";
import { NumberSlider, Segmented, Toggle, studioInput, studioLabel } from "@/components/admin/banner-studio/controls";
import { DirectPrint } from "@/components/admin/labels/DirectPrint";
import { LABEL_STOCK, CONTINUOUS_MAX_IN, CONTINUOUS_MIN_IN } from "@/lib/printing/label-stock-core";
import { PRINT_ROOT_CLASS, printCss, type JobPlan } from "@/lib/printing/label-studio-core";
import { DEFAULT_CALIBRATION } from "@/lib/printing/label-print-core";
import { qrArtSvg } from "@/lib/printing/qr-art-core";
import {
  MAX_BATCH_LABELS,
  MAX_ELEMENTS,
  STARTERS,
  alignTo,
  designChars,
  designChecks,
  designSize,
  designStock,
  expandBatch,
  moveLayer,
  newElId,
  newQr,
  newText,
  renderDesign,
  safeArea,
  sanitizeDesign,
  sanitizeElement,
  scanFixes,
  snap,
  starterDesign,
  type AlignHow,
  type DesignElement,
  type QrLabelDesign,
  type StarterId,
} from "@/lib/printing/qr-label-core";
import { inkPreviewUrl, scanDesign, type ScanGrade, type ScanResult } from "@/lib/printing/qr-verify-client";
import { ElementPanel } from "./ElementPanel";
import { downloadBlob, slug, svgToPng } from "./image-tools";

const DRAFT_KEY = "gw.qrStudio.draft.v1";
const SAVED_KEY = "gw.qrStudio.saved.v1";
const MAX_SAVED = 40;
const HISTORY = 60;
/** Browser memory guard for a batch: total artwork characters across all labels. */
const MAX_JOB_CHARS = 80_000_000;

type Saved = { id: string; name: string; savedAt: string; design: QrLabelDesign };

function readSaved(): Saved[] {
  try {
    const raw = JSON.parse(window.localStorage.getItem(SAVED_KEY) ?? "[]");
    if (!Array.isArray(raw)) return [];
    return raw
      .slice(0, MAX_SAVED)
      .filter((s) => s && typeof s.id === "string")
      .map((s) => ({ id: String(s.id).slice(0, 40), name: String(s.name ?? "Design").slice(0, 80), savedAt: String(s.savedAt ?? ""), design: sanitizeDesign(s.design) }));
  } catch {
    return [];
  }
}

const GRADE: Record<ScanGrade, { tone: BadgeTone; label: string }> = {
  excellent: { tone: "green", label: "Scan: excellent" },
  good: { tone: "green", label: "Scan: good" },
  fair: { tone: "gold", label: "Scan: fair" },
  fail: { tone: "danger", label: "Scan: FAILS" },
};

const elName = (e: DesignElement, i: number) => {
  const base = e.type === "qr" ? "QR code" : e.type === "code128" ? "Barcode" : e.type === "text" ? `Text "${e.text.slice(0, 18)}${e.text.length > 18 ? "…" : ""}"` : e.type === "image" ? "Picture" : e.shape === "line" ? "Line" : e.shape === "ellipse" ? "Circle" : "Box";
  return e.type === "qr" || e.type === "image" || e.type === "shape" || e.type === "code128" ? `${base} ${i + 1}` : base;
};
const ICON: Record<DesignElement["type"], string> = { qr: "▦", text: "T", image: "🖼", shape: "◻", code128: "║" };

type Drag = { id: string; mode: "move" | "resize" | "rotate"; sx: number; sy: number; ppi: number; start: DesignElement; cx: number; cy: number };

export function QrStudio() {
  const { toast } = useToast();
  const [d, setD] = useState<QrLabelDesign>(() => starterDesign("qr-caption"));
  const [sel, setSel] = useState<string | null>(null);
  const [past, setPast] = useState<QrLabelDesign[]>([]);
  const [future, setFuture] = useState<QrLabelDesign[]>([]);
  const lastPush = useRef(0);
  const [saved, setSaved] = useState<Saved[]>([]);
  const [ready, setReady] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [view, setView] = useState<"design" | "ink">("design");
  const [inkUrl, setInkUrl] = useState<string | null>(null);
  const [scan, setScan] = useState<ScanResult[] | null>(null);
  const [scanning, setScanning] = useState(false);
  const [override, setOverride] = useState(false);
  const [previewIdx, setPreviewIdx] = useState(0);
  const [printOpen, setPrintOpen] = useState(false);
  const [printing, setPrinting] = useState<string[] | null>(null);
  const [leftTab, setLeftTab] = useState<"start" | "label" | "batch" | "saved">("start");
  const drag = useRef<Drag | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  // One-shot restore of the working draft + saved list.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(DRAFT_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot read of localStorage after hydration
      if (raw) setD(sanitizeDesign(JSON.parse(raw)));
    } catch {
      /* ignore a damaged draft */
    }
    setSaved(readSaved());
    setReady(true);
  }, []);
  useEffect(() => {
    if (!ready) return;
    const t = window.setTimeout(() => {
      try {
        window.localStorage.setItem(DRAFT_KEY, JSON.stringify(d));
      } catch {
        /* quota: the draft just isn't kept */
      }
    }, 500);
    return () => window.clearTimeout(t);
  }, [d, ready]);

  const dRef = useRef(d);
  useEffect(() => {
    dRef.current = d;
  }, [d]);
  /** Apply a change. `record` groups rapid edits (sliders) into one undo step. */
  const update = useCallback((next: QrLabelDesign | ((cur: QrLabelDesign) => QrLabelDesign), record = true) => {
    const cur = dRef.current;
    const n = typeof next === "function" ? next(cur) : next;
    if (n === cur) return;
    if (record) {
      const now = Date.now();
      if (now - lastPush.current > 600) setPast((p) => [...p.slice(-HISTORY + 1), cur]);
      lastPush.current = now;
      setFuture([]);
    }
    dRef.current = n;
    setD(n);
  }, []);
  const undo = () => {
    if (!past.length) return;
    const prev = past[past.length - 1];
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [dRef.current, ...f].slice(0, HISTORY));
    dRef.current = prev;
    setD(prev);
    lastPush.current = 0;
  };
  const redo = () => {
    if (!future.length) return;
    const [nx, ...rest] = future;
    setFuture(rest);
    setPast((p) => [...p, dRef.current].slice(-HISTORY));
    dRef.current = nx;
    setD(nx);
    lastPush.current = 0;
  };

  const { W, H } = designSize(d);
  const area = useMemo(() => safeArea(d), [d]);
  const stock = useMemo(() => designStock(d), [d]);
  const batch = useMemo(() => expandBatch(d), [d]);
  const idx = Math.min(previewIdx, batch.labels.length - 1);
  const tokens = batch.labels[Math.max(0, idx)];
  const selected = d.elements.find((e) => e.id === sel) ?? null;
  const checks = useMemo(() => designChecks(d, tokens), [d, tokens]);
  const blocks = checks.filter((c) => c.level === "block");
  const previewSvg = useMemo(() => renderDesign(d, tokens, { guides: true, outline: true }), [d, tokens]);

  // Live scan check + printer-dot view, a moment after edits stop.
  useEffect(() => {
    let live = true;
    const t = window.setTimeout(() => {
      setScanning(true);
      void scanDesign(d, tokens)
        .then((r) => live && setScan(r))
        .catch(() => live && setScan(null))
        .finally(() => live && setScanning(false));
      if (view === "ink") void inkPreviewUrl(d, tokens).then((u) => live && setInkUrl(u)).catch(() => undefined);
    }, 900);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [d, tokens, view]);
  const scanFails = (scan ?? []).filter((s) => s.grade === "fail");
  const [fixing, setFixing] = useState<string | null>(null);
  /** Try the gentlest fixes first on the real printer dots; keep the first that reads well. */
  const makeItScan = async (elId: string) => {
    const el = dRef.current.elements.find((e) => e.id === elId);
    if (!el || el.type !== "qr") return;
    setFixing(elId);
    try {
      let fallback: { label: string; art: typeof el.art } | null = null;
      for (const fx of scanFixes(el.art)) {
        const trial = { ...dRef.current, elements: dRef.current.elements.map((e) => (e.id === elId ? { ...el, art: fx.art } : e)) };
        const r = (await scanDesign(trial, tokens)).find((x) => x.elId === elId);
        if (r && (r.grade === "excellent" || r.grade === "good")) {
          patchEl(elId, { art: fx.art } as Partial<DesignElement>);
          toast({ tone: "success", message: `Fixed with: ${fx.label}. Scan grade: ${r.grade}.` });
          return;
        }
        if (r && r.grade === "fair" && !fallback) fallback = fx;
      }
      if (fallback) {
        patchEl(elId, { art: fallback.art } as Partial<DesignElement>);
        toast({ tone: "warning", message: `Best fix: ${fallback.label} (fair). Making the QR bigger will help most.` });
      } else toast({ tone: "error", message: "No gentle fix worked. Make the QR bigger, shorten the link, or pick a plainer style." });
    } finally {
      setFixing(null);
    }
  };
  // A fresh failure needs a fresh "print anyway".
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset the override whenever the scan result changes
    setOverride(false);
  }, [scanFails.length]);

  // ── Element editing ──────────────────────────────────────────────────────
  const patchEl = (id: string, p: Partial<DesignElement>, record = true) =>
    update((cur) => ({ ...cur, elements: cur.elements.map((e) => (e.id === id ? (sanitizeElement({ ...e, ...p }, 20, 20) ?? e) : e)) }), record);
  const add = (el: DesignElement | null) => {
    if (!el) return;
    if (d.elements.length >= MAX_ELEMENTS) {
      toast({ tone: "warning", message: `A label can hold ${MAX_ELEMENTS} things. Remove one first.` });
      return;
    }
    update((cur) => ({ ...cur, elements: [...cur.elements, el] }));
    setSel(el.id);
  };
  const cx = area.x + area.w / 2;
  const cy = area.y + area.h / 2;
  const side = Math.min(area.w, area.h);
  const addQr = () => add(newQr(cx - side * 0.3, cy - side * 0.3, side * 0.6));
  const addText = () => add(newText(area.x, cy - 0.15, area.w, 0.3, "Your text here", { sizePt: 14 }));
  const addImage = () => add(sanitizeElement({ type: "image", x: cx - 0.4, y: cy - 0.4, w: 0.8, h: 0.8, tone: 100 }));
  const addShape = (shape: "rect" | "ellipse" | "line") =>
    add(sanitizeElement({ type: "shape", shape, x: area.x + 0.05, y: shape === "line" ? cy : area.y + 0.05, w: area.w - 0.1, h: shape === "line" ? 0.05 : area.h - 0.1, strokePt: shape === "line" ? 1.5 : 2, radius: shape === "rect" ? 0.08 : 0 }));
  const addBarcode = () => add(sanitizeElement({ type: "code128", value: "GW-{n}", x: area.x + area.w * 0.1, y: cy - 0.25, w: area.w * 0.8, h: 0.5, showText: true }));
  const remove = (id: string) => {
    update((cur) => ({ ...cur, elements: cur.elements.filter((e) => e.id !== id) }));
    setSel(null);
  };
  const duplicate = (id: string) => {
    const e = d.elements.find((x) => x.id === id);
    if (!e) return;
    const copy = sanitizeElement({ ...JSON.parse(JSON.stringify(e)), id: newElId(), x: e.x + 0.08, y: e.y + 0.08 }, 20, 20);
    add(copy);
  };
  const layer = (id: string, dir: "up" | "down" | "top" | "bottom") => update((cur) => ({ ...cur, elements: moveLayer(cur.elements, id, dir) }));
  const align = (how: AlignHow) => selected && update((cur) => ({ ...cur, elements: cur.elements.map((e) => (e.id === selected.id ? alignTo(e, how, area) : e)) }));
  const setLabel = (p: Partial<QrLabelDesign>) => update((cur) => sanitizeDesign({ ...cur, ...p }));
  const setBatch = (p: Partial<QrLabelDesign["batch"]>) => update((cur) => sanitizeDesign({ ...cur, batch: { ...cur.batch, ...p } }));
  const loadStarter = (id: StarterId) => {
    update(starterDesign(id, d.stockId, d.lengthIn));
    setSel(null);
    setPreviewIdx(0);
  };

  // ── Canvas: drag / resize / rotate ───────────────────────────────────────
  const BASE_PPI = Math.min(560 / W, 520 / H, 260);
  const ppi = BASE_PPI * zoom;
  const onDown = (e: RPointerEvent, el: DesignElement, mode: Drag["mode"]) => {
    e.stopPropagation();
    setSel(el.id);
    if (el.locked || !stageRef.current) return;
    const r = stageRef.current.getBoundingClientRect();
    drag.current = { id: el.id, mode, sx: e.clientX, sy: e.clientY, ppi, start: el, cx: r.left + (el.x + el.w / 2) * ppi, cy: r.top + (el.y + el.h / 2) * ppi };
    try {
      stageRef.current.setPointerCapture(e.pointerId);
    } catch {
      /* pointer already gone */
    }
    // One undo step for the whole drag.
    setPast((p) => [...p.slice(-HISTORY + 1), dRef.current]);
    setFuture([]);
  };
  const onMove = (e: RPointerEvent) => {
    const g = drag.current;
    if (!g) return;
    const dx = (e.clientX - g.sx) / g.ppi;
    const dy = (e.clientY - g.sy) / g.ppi;
    const s = g.start;
    const grid = e.altKey ? 0 : d.grid;
    let p: Partial<DesignElement>;
    if (g.mode === "move") p = { x: snap(s.x + dx, grid), y: snap(s.y + dy, grid) };
    else if (g.mode === "resize") {
      // Resize in the element's own frame so rotated boxes grow the way they point.
      const a = (-s.rot * Math.PI) / 180;
      const lx = dx * Math.cos(a) - dy * Math.sin(a);
      const ly = dx * Math.sin(a) + dy * Math.cos(a);
      const w = Math.max(0.1, snap(s.w + lx, grid));
      p = s.type === "qr" ? { w, h: w } : { w, h: Math.max(0.04, snap(s.h + ly, grid)) };
    } else {
      let deg = (Math.atan2(e.clientY - g.cy, e.clientX - g.cx) * 180) / Math.PI + 90;
      deg = ((Math.round(deg) % 360) + 360) % 360;
      if (e.shiftKey) deg = (Math.round(deg / 15) * 15) % 360;
      else for (const k of [0, 90, 180, 270, 360]) if (Math.abs(deg - k) <= 3) deg = k % 360;
      p = { rot: deg };
    }
    patchEl(g.id, p, false);
  };
  const onUp = () => {
    drag.current = null;
  };
  const onKey = (e: RKeyboardEvent) => {
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === "z") {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
      return;
    }
    if (mod && e.key.toLowerCase() === "y") {
      e.preventDefault();
      redo();
      return;
    }
    if (!selected) return;
    if (mod && e.key.toLowerCase() === "d") {
      e.preventDefault();
      duplicate(selected.id);
      return;
    }
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      remove(selected.id);
      return;
    }
    const step = e.shiftKey ? 0.1 : 0.01;
    const mv: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (mv[e.key] && !selected.locked) {
      e.preventDefault();
      patchEl(selected.id, { x: selected.x + mv[e.key][0], y: selected.y + mv[e.key][1] });
    }
    if (e.key === "Escape") setSel(null);
  };

  // ── Saving ───────────────────────────────────────────────────────────────
  const writeSaved = (list: Saved[]) => {
    try {
      window.localStorage.setItem(SAVED_KEY, JSON.stringify(list));
      setSaved(list);
      return true;
    } catch {
      toast({ tone: "error", message: "This browser is out of room for saved designs (big logos take space). Delete an old design or export it to a file." });
      return false;
    }
  };
  const saveDesign = (asNew: boolean) => {
    const existing = saved.find((s) => s.name === d.name);
    const id = !asNew && existing ? existing.id : `s${Date.now().toString(36)}`;
    const entry: Saved = { id, name: d.name, savedAt: new Date().toISOString(), design: d };
    const list = [entry, ...saved.filter((s) => s.id !== id)].slice(0, MAX_SAVED);
    if (writeSaved(list)) toast({ tone: "success", message: `Saved "${d.name}".` });
  };
  const exportFile = () => downloadBlob(`${slug(d.name)}.gwqr.json`, new Blob([JSON.stringify(d)], { type: "application/json" }));
  const importFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 3_000_000) {
      toast({ tone: "error", message: "That file is too big to be a label design." });
      return;
    }
    try {
      update(sanitizeDesign(JSON.parse(await f.text())));
      setSel(null);
      toast({ tone: "success", message: "Design opened." });
    } catch {
      toast({ tone: "error", message: "That isn't a QR Label Studio design file." });
    }
  };

  // ── Output ───────────────────────────────────────────────────────────────
  const jobChars = designChars(d) * batch.labels.length;
  const tooHeavy = jobChars > MAX_JOB_CHARS;
  const plan = useMemo<JobPlan | null>(() => {
    if (!printOpen || tooHeavy) return null;
    const items = batch.labels.map((k, i) => ({ subjectId: `qr-${i}`, title: `${d.name} ${k.n}`, copies: d.copies, svg: renderDesign(d, k, { print: true }) }));
    return { items, refused: [], totalLabels: items.length * d.copies, severity: "ok", messages: [], needsConfirm: false } as unknown as JobPlan;
  }, [printOpen, tooHeavy, batch, d]);
  const canPrint = !blocks.length && (!scanFails.length || override) && !tooHeavy;

  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(null);
    window.addEventListener("afterprint", done);
    const t = window.setTimeout(() => window.print(), 80);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("afterprint", done);
    };
  }, [printing]);
  const browserPrint = () => {
    if (!plan) return;
    setPrinting(plan.items.flatMap((p) => Array.from({ length: p.copies }, () => p.svg)));
  };
  const dlLabelSvg = () => downloadBlob(`${slug(d.name)}.svg`, new Blob([renderDesign(d, tokens, {})], { type: "image/svg+xml" }));
  const dlLabelPng = async () => {
    try {
      downloadBlob(`${slug(d.name)}-300dpi.png`, await svgToPng(renderDesign(d, tokens, {}), W * 300, H * 300, true));
    } catch (e) {
      toast({ tone: "error", message: e instanceof Error ? e.message : "Couldn't make the PNG." });
    }
  };
  const dlQr = async (fmt: "svg" | "png") => {
    if (selected?.type !== "qr") return;
    const r = qrArtSvg(selected.art, 2048, false);
    if (!r.ok) {
      toast({ tone: "error", message: r.error });
      return;
    }
    if (fmt === "svg") downloadBlob(`${slug(d.name)}-qr.svg`, new Blob([r.svg], { type: "image/svg+xml" }));
    else downloadBlob(`${slug(d.name)}-qr.png`, await svgToPng(r.svg, 2048, 2048, false));
  };

  const stockOptions = LABEL_STOCK.filter((s) => !s.caution);
  const cont = stock.form === "continuous";
  const scanFor = (id: string) => scan?.find((s) => s.elId === id);
  const tabBtn = (id: typeof leftTab, label: string) => (
    <button key={id} type="button" onClick={() => setLeftTab(id)} className={`rounded px-2 py-1 text-xs font-semibold ${leftTab === id ? "bg-[var(--admin-accent)] text-black" : "bg-black/30 text-white/70 hover:bg-white/10"}`}>
      {label}
    </button>
  );

  return (
    <div className="grid gap-4 xl:grid-cols-[300px_minmax(0,1fr)_360px]">
      {/* ── Left: start / label / batch / saved ── */}
      <aside className="space-y-3 rounded-[var(--admin-radius-lg)] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-3">
        <div className="flex flex-wrap gap-1">
          {tabBtn("start", "Start")}
          {tabBtn("label", "Label")}
          {tabBtn("batch", "Batch")}
          {tabBtn("saved", `Saved (${saved.length})`)}
        </div>
        {leftTab === "start" ? (
          <div className="space-y-2">
            <p className="text-xs text-white/60">Pick a starting layout. It replaces the current label (Undo brings it back).</p>
            {STARTERS.map((s) => (
              <button key={s.id} type="button" onClick={() => loadStarter(s.id)} className="block w-full rounded-md bg-black/30 p-2 text-left hover:bg-white/10">
                <span className="block text-sm font-semibold text-white">{s.label}</span>
                <span className="block text-[11px] text-white/55">{s.blurb}</span>
              </button>
            ))}
          </div>
        ) : null}
        {leftTab === "label" ? (
          <div className="space-y-3">
            <label className="block text-xs text-white/70">
              Design name
              <input className={studioInput} value={d.name} maxLength={80} onChange={(e) => setLabel({ name: e.target.value })} />
            </label>
            <label className="block text-xs text-white/70">
              Label roll
              <select className={studioInput} value={d.stockId} onChange={(e) => setLabel({ stockId: e.target.value })}>
                <optgroup label="Continuous (any length)">
                  {stockOptions.filter((s) => s.form === "continuous").map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.partNumber} · {s.name}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Die-cut (fixed size)">
                  {stockOptions.filter((s) => s.form === "die-cut").map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.partNumber} · {s.name}
                    </option>
                  ))}
                </optgroup>
              </select>
            </label>
            {cont ? <NumberSlider label="Label length" value={d.lengthIn} min={CONTINUOUS_MIN_IN} max={CONTINUOUS_MAX_IN} step={0.05} unit="in" onChange={(lengthIn) => setLabel({ lengthIn })} /> : null}
            <Segmented
              label="Reads"
              value={d.landscape ? "along" : "across"}
              options={[
                { value: "across", label: "Upright (across the roll)" },
                { value: "along", label: "Sideways (along the tape)" },
              ]}
              onChange={(v) => setLabel({ landscape: v === "along" })}
            />
            <p className="text-[10px] text-white/45">Sideways designs are turned 90° when printed, so long text and banners fit a continuous roll.</p>
            <NumberSlider label="Copies of each label" value={d.copies} min={1} max={500} onChange={(copies) => setLabel({ copies })} />
            <Toggle label="Halftone print (greys as fine dots, for logos behind codes and photos)" checked={d.halftone} onChange={(halftone) => setLabel({ halftone })} />
            <Segmented
              label="Snap grid"
              value={String(d.grid)}
              options={[
                { value: "0", label: "Off" },
                { value: "0.03125", label: "1/32″" },
                { value: "0.0625", label: "1/16″" },
                { value: "0.125", label: "1/8″" },
              ]}
              onChange={(g) => setLabel({ grid: Number(g) })}
            />
            <p className="text-[10px] text-white/45">Hold Alt while dragging to move freely. Shift + arrow keys = bigger nudges.</p>
            <p className="text-[11px] text-white/55">
              Label: {W.toFixed(2)}″ × {H.toFixed(2)}″ · printable {area.w.toFixed(2)}″ × {area.h.toFixed(2)}″ (blue dashes)
            </p>
          </div>
        ) : null}
        {leftTab === "batch" ? (
          <div className="space-y-3">
            <Segmented
              label="Make many different labels"
              value={d.batch.mode}
              options={[
                { value: "none", label: "Off" },
                { value: "serial", label: "Numbered" },
                { value: "rows", label: "From a list" },
              ]}
              onChange={(mode) => setBatch({ mode })}
            />
            {d.batch.mode !== "none" ? (
              <div className="grid grid-cols-3 gap-1">
                <label className="block text-[11px] text-white/60">
                  Start at
                  <input type="number" className={studioInput} value={d.batch.start} onChange={(e) => setBatch({ start: Number(e.target.value) })} />
                </label>
                <label className="block text-[11px] text-white/60">
                  Step
                  <input type="number" className={studioInput} value={d.batch.step} onChange={(e) => setBatch({ step: Number(e.target.value) })} />
                </label>
                <label className="block text-[11px] text-white/60">
                  Digits
                  <input type="number" className={studioInput} value={d.batch.pad} onChange={(e) => setBatch({ pad: Number(e.target.value) })} />
                </label>
              </div>
            ) : null}
            {d.batch.mode === "serial" ? <NumberSlider label="How many labels" value={d.batch.count} min={1} max={MAX_BATCH_LABELS} onChange={(count) => setBatch({ count })} /> : null}
            {d.batch.mode === "rows" ? (
              <label className="block text-xs text-white/70">
                One label per line. Split columns with a tab (paste from a spreadsheet) or |
                <textarea className={`${studioInput} min-h-[120px] font-mono text-[11px]`} value={d.batch.rows} onChange={(e) => setBatch({ rows: e.target.value })} placeholder={"Blue Dream | https://greenwaymarijuana.com/p/blue-dream\nGelato 41 | https://greenwaymarijuana.com/p/gelato-41"} />
              </label>
            ) : null}
            <div className="rounded border border-white/10 p-2 text-[11px] text-white/60">
              Use these in any text, QR or barcode: <code>{"{n}"}</code> the number, <code>{"{data}"}</code> the whole line, <code>{"{col1}"}</code>…<code>{"{col5}"}</code> one column, <code>{"{date}"}</code> today.
            </div>
            <p className="text-xs text-white/70">
              {batch.labels.length} different label{batch.labels.length === 1 ? "" : "s"} × {d.copies} = <strong>{batch.labels.length * d.copies}</strong> printed.
            </p>
          </div>
        ) : null}
        {leftTab === "saved" ? (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-1">
              <Button size="sm" variant="save" onClick={() => saveDesign(false)}>
                Save
              </Button>
              <Button size="sm" variant="neutral" onClick={() => saveDesign(true)}>
                Save as new
              </Button>
              <Button size="sm" variant="neutral" onClick={exportFile}>
                Export file
              </Button>
              <label className="inline-flex cursor-pointer items-center rounded-full bg-black/40 px-3 py-1 text-[11px] font-black uppercase tracking-[0.1em] text-white/80 ring-1 ring-white/20">
                Import
                <input type="file" accept=".json,application/json" className="hidden" onChange={(e) => void importFile(e.target.files?.[0])} />
              </label>
            </div>
            <p className="text-[10px] text-white/45">Saved in this browser on this computer. Export a file to keep a backup or move it to another computer.</p>
            {saved.length === 0 ? <p className="text-xs text-white/50">No saved designs yet.</p> : null}
            {saved.map((s) => (
              <div key={s.id} className="flex items-center gap-2 rounded bg-black/30 p-2">
                <span className="h-10 w-10 shrink-0 overflow-hidden rounded bg-white" dangerouslySetInnerHTML={{ __html: renderDesign(s.design, expandBatch(s.design).labels[0], {}).replace(/width="[^"]+in" height="[^"]+in"/, 'width="100%" height="100%"') }} />
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => { update(s.design); setSel(null); }}>
                  <span className="block truncate text-sm text-white">{s.name}</span>
                  <span className="block text-[10px] text-white/45">{s.savedAt ? new Date(s.savedAt).toLocaleString() : ""}</span>
                </button>
                <button type="button" className="text-xs text-white/50 hover:text-[var(--admin-danger,#f87171)]" title="Delete" onClick={() => writeSaved(saved.filter((x) => x.id !== s.id))}>
                  ✕
                </button>
              </div>
            ))}
          </div>
        ) : null}
      </aside>

      {/* ── Centre: toolbar + canvas + layers ── */}
      <section className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center gap-1 rounded-[var(--admin-radius-lg)] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-2">
          <Button size="sm" variant="primary" onClick={addQr}>+ QR</Button>
          <Button size="sm" variant="neutral" onClick={addText}>+ Text</Button>
          <Button size="sm" variant="neutral" onClick={addImage}>+ Picture</Button>
          <Button size="sm" variant="neutral" onClick={() => addShape("rect")}>+ Box</Button>
          <Button size="sm" variant="neutral" onClick={() => addShape("ellipse")}>+ Circle</Button>
          <Button size="sm" variant="neutral" onClick={() => addShape("line")}>+ Line</Button>
          <Button size="sm" variant="neutral" onClick={addBarcode}>+ Barcode</Button>
          <span className="mx-1 h-5 w-px bg-white/15" />
          <Button size="sm" variant="neutral" onClick={undo} disabled={!past.length} title="Ctrl/Cmd+Z">↶ Undo</Button>
          <Button size="sm" variant="neutral" onClick={redo} disabled={!future.length} title="Ctrl/Cmd+Shift+Z">↷ Redo</Button>
        </div>

        <div className="rounded-[var(--admin-radius-lg)] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-3">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Segmented label="View" value={view} options={[{ value: "design", label: "Design" }, { value: "ink", label: "Printer dots (exact)" }]} onChange={setView} />
            <div className="w-64">
              <NumberSlider label="Zoom" value={zoom} min={0.5} max={3} step={0.25} unit="×" onChange={setZoom} />
            </div>
            {batch.labels.length > 1 ? (
              <div className="flex items-center gap-1 text-xs text-white/70">
                <button type="button" className="rounded bg-black/30 px-2 py-1" onClick={() => setPreviewIdx(Math.max(0, idx - 1))}>‹</button>
                Label {idx + 1} / {batch.labels.length}
                <button type="button" className="rounded bg-black/30 px-2 py-1" onClick={() => setPreviewIdx(Math.min(batch.labels.length - 1, idx + 1))}>›</button>
              </div>
            ) : null}
          </div>
          <div className="overflow-auto rounded bg-[repeating-conic-gradient(#2a2a2a_0%_25%,#222_0%_50%)] bg-[length:20px_20px] p-6" style={{ maxHeight: 640 }}>
            <div
              ref={stageRef}
              tabIndex={0}
              onKeyDown={onKey}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              onPointerDown={() => setSel(null)}
              className="relative mx-auto bg-white shadow-xl outline-none focus-visible:ring-2 focus-visible:ring-[var(--admin-accent)]"
              style={{ width: W * ppi, height: H * ppi, borderRadius: stock.shape === "circle" ? "50%" : stock.form === "die-cut" ? 6 : 0, touchAction: "none" }}
              aria-label="Label canvas. Arrow keys move the selected item."
            >
              {view === "ink" && inkUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- local data URL of the printer-dot raster
                <img src={inkUrl} alt="Exact printer dots" className="absolute inset-0 h-full w-full" style={{ imageRendering: "pixelated" }} />
              ) : (
                <div className="absolute inset-0 [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: previewSvg }} />
              )}
              {d.elements.map((el) =>
                el.hidden ? null : (
                  <div
                    key={el.id}
                    onPointerDown={(e) => onDown(e, el, "move")}
                    className={`absolute ${el.locked ? "cursor-default" : "cursor-move"} ${sel === el.id ? "outline outline-2 outline-[var(--admin-accent)]" : "hover:outline hover:outline-1 hover:outline-sky-400/70"}`}
                    style={{ left: el.x * ppi, top: el.y * ppi, width: el.w * ppi, height: (el.type === "qr" ? el.w : el.h) * ppi, transform: el.rot ? `rotate(${el.rot}deg)` : undefined, transformOrigin: "50% 50%" }}
                  >
                    {sel === el.id && !el.locked ? (
                      <>
                        <span onPointerDown={(e) => onDown(e, el, "resize")} className="absolute -bottom-1.5 -right-1.5 h-3 w-3 cursor-nwse-resize rounded-sm bg-[var(--admin-accent)] ring-1 ring-black" title="Drag to resize" />
                        <span onPointerDown={(e) => onDown(e, el, "rotate")} className="absolute -top-6 left-1/2 h-3.5 w-3.5 -translate-x-1/2 cursor-grab rounded-full bg-[var(--admin-accent)] ring-1 ring-black" title="Drag to rotate (Shift = 15° steps)" />
                        <span className="pointer-events-none absolute -top-3 left-1/2 h-3 w-px -translate-x-1/2 bg-[var(--admin-accent)]" />
                      </>
                    ) : null}
                  </div>
                ),
              )}
            </div>
          </div>
          <p className="mt-2 text-[11px] text-white/45">Click to select · drag to move · square handle resizes · round handle rotates (snaps to 0/90/180/270, Shift = 15° steps) · arrows nudge · Ctrl/Cmd+D duplicates · Delete removes.</p>
        </div>

        <div className="rounded-[var(--admin-radius-lg)] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-3">
          <span className={studioLabel}>Layers (top of the list prints on top)</span>
          {d.elements.length === 0 ? <p className="text-xs text-white/50">Empty label. Add a QR or text above.</p> : null}
          <div className="space-y-1">
            {d.elements
              .map((e, i) => ({ e, i }))
              .reverse()
              .map(({ e, i }) => {
                const sc = e.type === "qr" ? scanFor(e.id) : undefined;
                return (
                  <div key={e.id} className={`flex items-center gap-2 rounded px-2 py-1 text-xs ${sel === e.id ? "bg-[var(--admin-accent-soft)] text-white" : "bg-black/30 text-white/75"}`}>
                    <span className="w-4 text-center">{ICON[e.type]}</span>
                    <button type="button" className="min-w-0 flex-1 truncate text-left" onClick={() => setSel(e.id)}>
                      {elName(e, i)}
                      {e.rot ? <span className="text-white/40"> · {e.rot}°</span> : null}
                    </button>
                    {sc ? <Badge tone={GRADE[sc.grade].tone}>{GRADE[sc.grade].label.replace("Scan: ", "")}</Badge> : null}
                    <button type="button" title={e.hidden ? "Show" : "Hide"} onClick={() => patchEl(e.id, { hidden: e.hidden ? undefined : true })}>{e.hidden ? "🙈" : "👁"}</button>
                    <button type="button" title={e.locked ? "Unlock" : "Lock"} onClick={() => patchEl(e.id, { locked: e.locked ? undefined : true })}>{e.locked ? "🔒" : "🔓"}</button>
                    <button type="button" title="Bring forward" onClick={() => layer(e.id, "up")}>▲</button>
                    <button type="button" title="Send backward" onClick={() => layer(e.id, "down")}>▼</button>
                  </div>
                );
              })}
          </div>
        </div>
      </section>

      {/* ── Right: properties, checks, output ── */}
      <aside className="space-y-3">
        <div className="rounded-[var(--admin-radius-lg)] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-3">
          {selected ? (
            <>
              <div className="mb-2 flex flex-wrap items-center gap-1">
                <span className="mr-auto text-sm font-semibold text-white">{elName(selected, d.elements.indexOf(selected))}</span>
                <Button size="sm" variant="neutral" onClick={() => duplicate(selected.id)}>Duplicate</Button>
                <Button size="sm" variant="danger" onClick={() => remove(selected.id)}>Delete</Button>
              </div>
              <div className="mb-2 flex flex-wrap gap-1">
                {(
                  [
                    ["left", "⇤"],
                    ["hcenter", "↔"],
                    ["right", "⇥"],
                    ["top", "⤒"],
                    ["vcenter", "↕"],
                    ["bottom", "⤓"],
                  ] as [AlignHow, string][]
                ).map(([h, icon]) => (
                  <button key={h} type="button" title={`Align ${h} (printable area)`} onClick={() => align(h)} className="rounded bg-black/30 px-2 py-1 text-xs text-white/75 hover:bg-white/10">
                    {icon}
                  </button>
                ))}
                <button type="button" title="Bring to front" onClick={() => layer(selected.id, "top")} className="rounded bg-black/30 px-2 py-1 text-xs text-white/75 hover:bg-white/10">Front</button>
                <button type="button" title="Send to back" onClick={() => layer(selected.id, "bottom")} className="rounded bg-black/30 px-2 py-1 text-xs text-white/75 hover:bg-white/10">Back</button>
              </div>
              <ElementPanel el={selected} patch={(p) => patchEl(selected.id, p)} />
              {selected.type === "qr" ? (
                <div className="mt-2 flex flex-wrap gap-1">
                  <Button size="sm" variant="neutral" onClick={() => void dlQr("png")}>QR PNG (transparent)</Button>
                  <Button size="sm" variant="neutral" onClick={() => void dlQr("svg")}>QR SVG</Button>
                </div>
              ) : null}
            </>
          ) : (
            <p className="text-sm text-white/60">Click something on the label to edit it, or add a QR / text from the toolbar.</p>
          )}
        </div>

        <div className="rounded-[var(--admin-radius-lg)] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-3">
          <div className="mb-2 flex items-center gap-2">
            <span className="text-sm font-semibold text-white">Checks</span>
            {scanning ? <span className="text-[11px] text-white/45">scanning…</span> : null}
          </div>
          {(scan ?? []).map((s) => {
            const i = d.elements.findIndex((e) => e.id === s.elId);
            return (
              <div key={s.elId} className="mb-1 rounded bg-black/30 p-2 text-[11px] text-white/75">
                <Badge tone={GRADE[s.grade].tone}>{GRADE[s.grade].label}</Badge> <span className="text-white/50">QR code {i + 1}</span>
                <p className="mt-1">{s.note}</p>
                {s.expected ? <p className="mt-1 break-all text-white/40">Opens: {s.expected}</p> : null}
                {s.grade === "fail" || s.grade === "fair" ? (
                  <div className="mt-1">
                    <Button size="sm" variant="special" disabled={!!fixing} onClick={() => void makeItScan(s.elId)}>
                      {fixing === s.elId ? "Trying fixes…" : "✨ Make it scan"}
                    </Button>
                  </div>
                ) : null}
              </div>
            );
          })}
          {checks.length === 0 && !(scan ?? []).length ? <p className="text-xs text-white/55">All good.</p> : null}
          {checks.map((c, i) => (
            <button key={i} type="button" onClick={() => c.elId && setSel(c.elId)} className={`mb-1 block w-full rounded p-1.5 text-left text-[11px] ${c.level === "block" ? "bg-red-500/15 text-red-200" : c.level === "warn" ? "bg-yellow-500/10 text-[var(--admin-gold)]" : "bg-black/20 text-white/60"}`}>
              {c.level === "block" ? "⛔ " : c.level === "warn" ? "⚠️ " : "ℹ️ "}
              {c.text}
            </button>
          ))}
          <p className="mt-2 text-[10px] text-white/40">The scan check reads the exact printer dots with a phone-style decoder, then again smaller and blurred. Always test one printed label with your phone before a big batch.</p>
        </div>

        <div className="rounded-[var(--admin-radius-lg)] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-3">
          <span className="text-sm font-semibold text-white">Print &amp; download</span>
          <p className="mb-2 text-[11px] text-white/55">
            {batch.labels.length * d.copies} label{batch.labels.length * d.copies === 1 ? "" : "s"} on {stock.partNumber} ({stock.acrossIn.toFixed(2)}″ × {stock.feedIn.toFixed(2)}″).
          </p>
          {blocks.length ? <p className="mb-2 text-[11px] text-red-200">Fix the ⛔ items above before printing.</p> : null}
          {tooHeavy ? <p className="mb-2 text-[11px] text-red-200">This batch is too heavy for the browser (big pictures × many labels). Print fewer labels per run or use a smaller logo.</p> : null}
          {scanFails.length ? <Toggle label="A QR failed the scan check. Print anyway (I tested it with my phone)." checked={override} onChange={setOverride} /> : null}
          {!printOpen ? (
            <Button variant="primary" size="md" disabled={!canPrint} onClick={() => setPrintOpen(true)}>
              Get ready to print
            </Button>
          ) : plan ? (
            <div className="space-y-2">
              <DirectPrint stock={stock} plan={plan} title={d.name} disabled={!canPrint} halftone={d.halftone} onPrinted={() => toast({ tone: "success", message: "Sent to the Brother." })} />
              <div className="flex flex-wrap gap-1">
                <Button size="sm" variant="neutral" disabled={!canPrint} onClick={browserPrint}>Print with the browser dialog</Button>
                <Button size="sm" variant="neutral" onClick={() => setPrintOpen(false)}>Close</Button>
              </div>
            </div>
          ) : null}
          <div className="mt-3 flex flex-wrap gap-1 border-t border-white/10 pt-2">
            <Button size="sm" variant="neutral" onClick={() => void dlLabelPng()}>Label PNG (300 dpi)</Button>
            <Button size="sm" variant="neutral" onClick={dlLabelSvg}>Label SVG</Button>
          </div>
        </div>
      </aside>

      {printing && typeof document !== "undefined"
        ? createPortal(
            <div className={PRINT_ROOT_CLASS} aria-hidden>
              <style>{printCss(stock, DEFAULT_CALIBRATION)}</style>
              {printing.map((svg, i) => (
                <div key={i} className="gw-label-page">
                  <div className="gw-label-art" dangerouslySetInnerHTML={{ __html: svg }} />
                </div>
              ))}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
