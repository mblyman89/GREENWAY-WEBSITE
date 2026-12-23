/**
 * D-HERO-1 — Banner Studio: separate phone / computer layouts, custom button
 * sizes, and saved groups. PURE (no DOM, no I/O). Type-only imports, so the
 * design core can import the runtime helpers here without an import cycle.
 *
 * Owner request (verbatim, 2026-12):
 *   "I also need help separating the mobile and computer layouts. right now,
 *    when I change one, it affects the other, so they are still linked some
 *    how and we need to make sure the layouts are completely separated so I
 *    can build both perfectly for each screen. I also need a way to increase
 *    the boarder size of buttons, as well as making the buttons a custom size,
 *    both width and height. I want to be able to increase/ maximize the font
 *    inside the button so it is as big as possible. I want to be able to add a
 *    boarder around the text in the button. I think there is a way for me to
 *    join things together by selecting multiple things, but I cant find the
 *    button for it. please add that feature/ button for me."
 *
 * Why the layouts were linked: a phone position (mx / my / mw / mh, image
 * focusXMobile / focusYMobile) of `null` means "same as the computer". So the
 * first time an item was moved on the computer, the phone copy moved with it.
 * `pinPhoneLayout` freezes the phone copy at its old place the moment a
 * computer edit would otherwise drag it along. Nothing is ever unpinned
 * silently; "Reset phone layout" is still the owner's explicit way back.
 */
import type { BannerDesign, DesignButton, DesignDevice } from "./banner-design-core";

// ── Phone / computer separation ─────────────────────────────────────────────

type Pos = { id: string; x: number; y: number; mx: number | null; my: number | null };

function pinXY<T extends Pos>(prev: T | undefined, cur: T): T {
  if (!prev || cur.mx !== null || cur.my !== null) return cur;
  if (prev.x === cur.x && prev.y === cur.y) return cur;
  return { ...cur, mx: prev.x, my: prev.y };
}

/**
 * Call with the design BEFORE and AFTER an edit made in the COMPUTER layout.
 * Any phone value that was still following the computer, and would now move,
 * is frozen at its old value. Returns `next` itself when nothing needed it.
 */
export function pinPhoneLayout(prev: BannerDesign, next: BannerDesign): BannerDesign {
  let changed = false;
  const mark = <T,>(a: T, b: T): T => {
    if (a !== b) changed = true;
    return b;
  };
  const pb = new Map(prev.boxes.map((b) => [b.id, b]));
  const boxes = next.boxes.map((b) => {
    const p = pb.get(b.id);
    let out = pinXY(p, b);
    if (p && out.mw === null && p.w !== out.w) out = { ...out, mw: p.w };
    return mark(b, out);
  });
  const pbt = new Map(prev.buttons.map((b) => [b.id, b]));
  const buttons = next.buttons.map((b) => {
    const p = pbt.get(b.id);
    let out = pinXY(p, b);
    // The preset size is shared, so a computer preset change freezes the phone size.
    if (p && p.size !== out.size && out.heightM === undefined && out.fontSizeM === undefined) {
      const was = PRESET_PX[p.size];
      out = { ...out, heightM: was.hm, fontSizeM: was.fontM };
    }
    return mark(b, out);
  });
  const pe = new Map((prev.elements ?? []).map((e) => [e.id, e]));
  const elements = next.elements?.map((e) => {
    const p = pe.get(e.id);
    let out = pinXY(p, e);
    if (p && out.mw === null && p.w !== out.w) out = { ...out, mw: p.w };
    if (p && out.mh === null && p.h !== null && out.h !== null && p.h !== out.h) out = { ...out, mh: p.h };
    return mark(e, out);
  });
  let image = next.image;
  const pi = prev.image;
  if (image.focusXMobile === null && image.focusYMobile === null && (pi.focusX !== image.focusX || pi.focusY !== image.focusY)) {
    image = { ...image, focusXMobile: pi.focusX, focusYMobile: pi.focusY };
    changed = true;
  }
  if (!changed) return next;
  return { ...next, image, boxes, buttons, ...(elements ? { elements } : {}) };
}

/** True when the item is switched off for this layout (Hide on phones / Hide on computers). */
export function hiddenOn(item: { hideOnMobile?: boolean; hideOnDesktop?: boolean }, device: DesignDevice): boolean {
  return !!(device === "mobile" ? item.hideOnMobile : item.hideOnDesktop);
}

/** "Reset phone layout": every phone position / size follows the computer again. */
export function resetPhoneLayout(design: BannerDesign): BannerDesign {
  return {
    ...design,
    image: { ...design.image, focusXMobile: null, focusYMobile: null },
    boxes: design.boxes.map((b) => ({ ...b, mx: null, my: null, mw: null })),
    buttons: design.buttons.map((b) => {
      const rest = { ...b, mx: null, my: null };
      delete rest.widthM;
      delete rest.heightM;
      delete rest.fontSizeM;
      return rest;
    }),
    ...(design.elements ? { elements: design.elements.map((e) => ({ ...e, mx: null, my: null, mw: null, mh: null })) } : {}),
  };
}

/** True when the phone layout has any value of its own. */
export function hasPhoneLayout(design: BannerDesign): boolean {
  return (
    design.image.focusXMobile !== null ||
    design.image.focusYMobile !== null ||
    design.boxes.some((b) => b.mx !== null || b.my !== null || b.mw !== null) ||
    design.buttons.some((b) => b.mx !== null || b.my !== null || b.widthM !== undefined || b.heightM !== undefined || b.fontSizeM !== undefined) ||
    (design.elements ?? []).some((e) => e.mx !== null || e.my !== null || e.mw !== null || e.mh !== null)
  );
}

// ── Custom button size, border and letter outline ───────────────────────────

/** Mirrors BUTTON_SIZE_PX in banner-design-core (kept here to avoid a runtime cycle; pinned by the self-test there). */
export const PRESET_PX: Record<"sm" | "md" | "lg", { h: number; hm: number; font: number; fontM: number; px: number }> = {
  sm: { h: 32, hm: 28, font: 11, fontM: 10, px: 12 },
  md: { h: 40, hm: 34, font: 13, fontM: 11, px: 18 },
  lg: { h: 48, hm: 40, font: 15, fontM: 13, px: 24 },
};

export const BTN_W_MIN = 24;
export const BTN_W_MAX = 1200;
export const BTN_H_MIN = 16;
export const BTN_H_MAX = 400;
export const BTN_FONT_MIN = 6;
export const BTN_FONT_MAX = 200;
export const BTN_BORDER_MAX = 24;
export const BTN_TEXT_STROKE_MAX = 8;

/** Optional button fields; each is written only when the owner sets it (older designs stay byte-identical). */
export type ButtonSizeFields = {
  /** Computer width / height / text size in px at the 1408 reference; absent = the preset (width: fits the words). */
  width?: number;
  height?: number;
  fontSize?: number;
  /** Phone width / height / text size in px at the 390 reference; absent = the preset. */
  widthM?: number;
  heightM?: number;
  fontSizeM?: number;
  /** Border thickness px; absent = 1. */
  borderWidth?: number;
  /** Outline around the letters (px) + colour; absent = none. */
  textStroke?: number;
  textStrokeColor?: string;
};

function numIn(v: unknown, min: number, max: number, step: number): number | undefined {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : Number.NaN;
  if (!Number.isFinite(n)) return undefined;
  const r = Math.round(Math.min(max, Math.max(min, n)) / step) * step;
  return Math.round(r * 100) / 100;
}

function hex6(v: unknown): string {
  if (typeof v !== "string") return "#000000";
  const t = v.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(t)) return t;
  if (/^#[0-9a-f]{3}$/.test(t)) return `#${t[1]}${t[1]}${t[2]}${t[2]}${t[3]}${t[3]}`;
  return "#000000";
}

export function normalizeButtonSize(raw: Record<string, unknown>): ButtonSizeFields {
  const out: ButtonSizeFields = {};
  const set = (k: keyof ButtonSizeFields, v: number | undefined) => {
    if (v !== undefined) (out as Record<string, unknown>)[k] = v;
  };
  set("width", numIn(raw.width, BTN_W_MIN, BTN_W_MAX, 1));
  set("height", numIn(raw.height, BTN_H_MIN, BTN_H_MAX, 1));
  set("fontSize", numIn(raw.fontSize, BTN_FONT_MIN, BTN_FONT_MAX, 0.5));
  set("widthM", numIn(raw.widthM, BTN_W_MIN, BTN_W_MAX, 1));
  set("heightM", numIn(raw.heightM, BTN_H_MIN, BTN_H_MAX, 1));
  set("fontSizeM", numIn(raw.fontSizeM, BTN_FONT_MIN, BTN_FONT_MAX, 0.5));
  const bw = numIn(raw.borderWidth, 0, BTN_BORDER_MAX, 0.5);
  if (bw !== undefined && bw !== 1) out.borderWidth = bw;
  const ts = numIn(raw.textStroke, 0, BTN_TEXT_STROKE_MAX, 0.5);
  if (ts) {
    out.textStroke = ts;
    out.textStrokeColor = hex6(raw.textStrokeColor);
  }
  return out;
}

type SizedButton = Pick<DesignButton, "size" | "label" | "uppercase"> & ButtonSizeFields & { iconPath?: string; iconPos?: string };

/** The px a button uses on one layout (reference width), preset where not customised. */
export function buttonDims(btn: SizedButton, device: DesignDevice): { w: number | null; h: number; font: number; pad: number } {
  const p = PRESET_PX[btn.size];
  if (device === "mobile") return { w: btn.widthM ?? null, h: btn.heightM ?? p.hm, font: btn.fontSizeM ?? p.fontM, pad: p.px };
  return { w: btn.width ?? null, h: btn.height ?? p.h, font: btn.fontSize ?? p.font, pad: p.px };
}

/** Width of one character relative to the font size (uppercase carries 0.12em tracking). */
export const charFactor = (uppercase: boolean) => (uppercase ? 0.74 : 0.6);
/** Inner side padding (each side) of a fixed-width button, in em. */
export const FIXED_PAD_EM = 0.35;

/**
 * "Biggest text that fits": the largest text size (px, 0.5 steps) whose label
 * fits inside the button on this layout. With an automatic width only the
 * height limits it (the button grows sideways).
 */
export function fitButtonFont(btn: SizedButton, device: DesignDevice): number {
  const { w, h } = buttonDims(btn, device);
  const iconOnly = !!btn.iconPath && btn.iconPos === "only";
  const chars = iconOnly ? 1 : Math.max(1, btn.label.trim().length);
  const icon = btn.iconPath && !iconOnly ? 1.75 : 0; // 1.25em icon + 0.5em gap
  let f = h * (iconOnly ? 0.55 : 0.72);
  if (w !== null) f = Math.min(f, w / (chars * charFactor(btn.uppercase) + icon + 2 * FIXED_PAD_EM));
  const out = Math.floor(Math.max(BTN_FONT_MIN, Math.min(BTN_FONT_MAX, f)) * 2) / 2;
  return out;
}

/** Natural width (px) of a preset button, to seed the width slider. */
export function naturalButtonWidth(btn: SizedButton, device: DesignDevice): number {
  const { font, pad } = buttonDims(btn, device);
  return Math.round(Math.max(1, btn.label.trim().length) * font * charFactor(btn.uppercase) + 2 * pad);
}

// ── Saved groups (Group / Ungroup) ──────────────────────────────────────────

export type GroupTarget = "box" | "button" | "element";
export type GroupRef = { target: GroupTarget; id: string };
type Grouped = { id: string; grp?: string };

function every(design: BannerDesign): { target: GroupTarget; it: Grouped }[] {
  return [
    ...design.boxes.map((it) => ({ target: "box" as const, it })),
    ...design.buttons.map((it) => ({ target: "button" as const, it })),
    ...(design.elements ?? []).map((it) => ({ target: "element" as const, it })),
  ];
}

export function normalizeGrp(v: unknown): { grp?: string } {
  if (typeof v !== "string") return {};
  const t = v.trim().slice(0, 24);
  return /^[a-z0-9-]+$/i.test(t) ? { grp: t } : {};
}

/** The group id of an item (undefined = not grouped). */
export function groupOf(design: BannerDesign, r: GroupRef): string | undefined {
  return every(design).find((x) => x.target === r.target && x.it.id === r.id)?.it.grp;
}

/** Every member of the item's saved group (just the item itself when ungrouped). */
export function groupMembers(design: BannerDesign, r: GroupRef): GroupRef[] {
  const g = groupOf(design, r);
  if (!g) return [r];
  const m = every(design).filter((x) => x.it.grp === g).map((x) => ({ target: x.target, id: x.it.id }));
  return m.length > 1 ? m : [r];
}

/** Expand a selection so every saved group in it is whole. */
export function expandGroups(design: BannerDesign, refs: GroupRef[]): GroupRef[] {
  const out: GroupRef[] = [];
  const has = (r: GroupRef) => out.some((x) => x.target === r.target && x.id === r.id);
  for (const r of refs) for (const m of groupMembers(design, r)) if (!has(m)) out.push(m);
  return out;
}

function apply(design: BannerDesign, fn: (target: GroupTarget, it: Grouped) => Grouped): BannerDesign {
  return {
    ...design,
    boxes: design.boxes.map((b) => fn("box", b) as typeof b),
    buttons: design.buttons.map((b) => fn("button", b) as typeof b),
    ...(design.elements ? { elements: design.elements.map((e) => fn("element", e) as typeof e) } : {}),
  };
}

/** Join 2+ items into one saved group (they select, move and nudge together). */
export function groupItems(design: BannerDesign, refs: GroupRef[]): BannerDesign {
  if (refs.length < 2) return design;
  const used = new Set(every(design).map((x) => x.it.grp).filter(Boolean));
  let n = 1;
  while (used.has(`g${n}`)) n += 1;
  const id = `g${n}`;
  const inSel = (t: GroupTarget, i: string) => refs.some((r) => r.target === t && r.id === i);
  return apply(design, (t, it) => (inSel(t, it.id) ? { ...it, grp: id } : it));
}

/** Break the saved groups of the selected items apart. */
export function ungroupItems(design: BannerDesign, refs: GroupRef[]): BannerDesign {
  const gone = new Set(refs.map((r) => groupOf(design, r)).filter((g): g is string => !!g));
  if (!gone.size) return design;
  return apply(design, (_t, it) => {
    if (!it.grp || !gone.has(it.grp)) return it;
    const rest = { ...it };
    delete rest.grp;
    return rest;
  });
}

/** True when the whole selection is exactly one saved group. */
export function isOneGroup(design: BannerDesign, refs: GroupRef[]): boolean {
  if (refs.length < 2) return false;
  const g = groupOf(design, refs[0]!);
  return !!g && refs.every((r) => groupOf(design, r) === g) && groupMembers(design, refs[0]!).length === refs.length;
}

// ── Self-tests (registered in scripts/compliance/run-pure-selftests.ts) ─────

export function __runBannerSplitTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (c: boolean, m: string) => {
    if (c) passed += 1;
    else {
      failed += 1;
      console.error(`FAIL banner-split-core: ${m}`);
    }
  };
  const box = (id: string, o: Record<string, unknown> = {}) => ({ id, x: 10, y: 10, w: 40, mx: null, my: null, mw: null, ...o });
  const btn = (id: string, o: Record<string, unknown> = {}) => ({ id, x: 10, y: 70, mx: null, my: null, size: "md", label: "Shop now", uppercase: true, ...o });
  const el = (id: string, o: Record<string, unknown> = {}) => ({ id, x: 50, y: 50, w: 10, h: 10, mx: null, my: null, mw: null, mh: null, ...o });
  const D = (o: Record<string, unknown> = {}) =>
    ({ image: { focusX: 50, focusY: 50, focusXMobile: null, focusYMobile: null }, boxes: [box("a")], buttons: [btn("b")], elements: [el("e")], ...o }) as unknown as BannerDesign;

  // pinPhoneLayout
  const d0 = D();
  ok(pinPhoneLayout(d0, d0) === d0, "no change → same object");
  const mv = pinPhoneLayout(d0, D({ boxes: [box("a", { x: 30 })] }));
  ok(mv.boxes[0]!.x === 30 && mv.boxes[0]!.mx === 10 && mv.boxes[0]!.my === 10, "computer move pins phone at old spot");
  const wd = pinPhoneLayout(d0, D({ boxes: [box("a", { w: 70 })] }));
  ok(wd.boxes[0]!.mw === 40 && wd.boxes[0]!.mx === null, "computer width pins phone width only");
  const already = D({ boxes: [box("a", { mx: 5, my: 6 })] });
  ok(pinPhoneLayout(already, D({ boxes: [box("a", { x: 30, mx: 5, my: 6 })] })).boxes[0]!.mx === 5, "own phone spot kept");
  const bm = pinPhoneLayout(d0, D({ buttons: [btn("b", { y: 80 })] }));
  ok(bm.buttons[0]!.my === 70 && bm.buttons[0]!.mx === 10, "button pinned");
  const bs = pinPhoneLayout(d0, D({ buttons: [btn("b", { size: "lg" })] }));
  ok(bs.buttons[0]!.heightM === 34 && bs.buttons[0]!.fontSizeM === 11, "computer preset change freezes phone size");
  const em = pinPhoneLayout(d0, D({ elements: [el("e", { x: 60, w: 20, h: 30 })] }));
  ok(em.elements![0]!.mx === 50 && em.elements![0]!.mw === 10 && em.elements![0]!.mh === 10, "shape pinned (pos, width, height)");
  const im = pinPhoneLayout(d0, D({ image: { focusX: 20, focusY: 50, focusXMobile: null, focusYMobile: null } }));
  ok(im.image.focusXMobile === 50 && im.image.focusYMobile === 50, "picture focus pinned");
  const added = pinPhoneLayout(d0, D({ boxes: [box("a"), box("new", { x: 80 })] }));
  ok(added.boxes[1]!.mx === null, "new item is not pinned");
  ok(hiddenOn({ hideOnDesktop: true }, "desktop") && !hiddenOn({ hideOnDesktop: true }, "mobile") && hiddenOn({ hideOnMobile: true }, "mobile"), "hiddenOn per layout");
  ok(hasPhoneLayout(mv) && !hasPhoneLayout(resetPhoneLayout(mv)), "reset phone layout");
  ok(!hasPhoneLayout(d0) && hasPhoneLayout(D({ buttons: [btn("b", { heightM: 50 })] })), "phone button size counts as phone layout");

  // button size
  ok(Object.keys(normalizeButtonSize({})).length === 0, "nothing set → nothing written");
  const ns = normalizeButtonSize({ width: 5000, height: 1, fontSize: "30", borderWidth: 1, textStroke: 2, textStrokeColor: "#FFF" });
  ok(ns.width === BTN_W_MAX && ns.height === BTN_H_MIN && ns.fontSize === 30, "clamped + string numbers");
  ok(ns.borderWidth === undefined, "border 1 = default, not written");
  ok(ns.textStroke === 2 && ns.textStrokeColor === "#ffffff", "letter outline + colour");
  ok(normalizeButtonSize({ textStroke: 0, textStrokeColor: "#fff" }).textStrokeColor === undefined, "no outline → no colour");
  ok(normalizeButtonSize({ borderWidth: 6 }).borderWidth === 6, "thick border");
  const sb = { size: "md" as const, label: "Shop now", uppercase: true };
  ok(buttonDims(sb, "desktop").h === 40 && buttonDims(sb, "mobile").h === 34, "preset dims");
  ok(buttonDims({ ...sb, height: 90 }, "mobile").h === 34, "computer height does not touch phone");
  ok(buttonDims({ ...sb, heightM: 60 }, "desktop").h === 40, "phone height does not touch computer");
  ok(fitButtonFont({ ...sb, height: 100 }, "desktop") === 72, "auto width: height limits the text");
  const fw = fitButtonFont({ ...sb, height: 100, width: 300 }, "desktop");
  ok(fw > 13 && fw < 72 && fw * (8 * 0.74 + 0.7) <= 300, `fixed width limits the text (${fw})`);
  ok(fitButtonFont({ ...sb, heightM: 50, widthM: 200 }, "mobile") !== fitButtonFont({ ...sb, heightM: 50, widthM: 200 }, "desktop"), "fit is per layout");
  ok(naturalButtonWidth(sb, "desktop") > naturalButtonWidth(sb, "mobile"), "natural width per layout");

  // groups
  const g0 = D({ boxes: [box("a"), box("c")] });
  const A = { target: "box" as const, id: "a" };
  const B = { target: "button" as const, id: "b" };
  const C = { target: "box" as const, id: "c" };
  ok(groupItems(g0, [A]) === g0, "one item cannot be a group");
  const g1 = groupItems(g0, [A, B]);
  ok(groupOf(g1, A) === "g1" && groupOf(g1, B) === "g1" && groupOf(g1, C) === undefined, "group written");
  ok(groupMembers(g1, B).length === 2 && groupMembers(g1, C).length === 1, "members");
  ok(expandGroups(g1, [A]).length === 2 && expandGroups(g1, [A, B, C]).length === 3, "expand selection");
  ok(isOneGroup(g1, [A, B]) && !isOneGroup(g1, [A, C]), "isOneGroup");
  const g2 = groupItems(g1, [C, { target: "element", id: "e" }]);
  ok(groupOf(g2, C) === "g2", "second group gets a new id");
  const u = ungroupItems(g2, [A]);
  ok(groupOf(u, A) === undefined && groupOf(u, B) === undefined && groupOf(u, C) === "g2", "ungroup only that group");
  ok(!("grp" in u.boxes[0]!), "grp key removed");
  ok(normalizeGrp("g1").grp === "g1" && normalizeGrp("bad id!").grp === undefined && normalizeGrp(3).grp === undefined, "normalizeGrp");

  return { passed, failed };
}
