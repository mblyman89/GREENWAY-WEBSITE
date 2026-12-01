"use client";

/** The workspace left-rail tabs (Print Studio, and D293 Newsletter Studio). */
import type { WsTab } from "./PrintWorkspace";

// D263 S11: the Print Studio's left rail (wide = the panel opens wider in Auto width).
export const PRINT_TABS: WsTab[] = [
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
export const EMAIL_TABS: WsTab[] = [
  ...PRINT_TABS.slice(0, 5),
  { id: "anims", icon: "🎞️", label: "Lottie", title: "Lottie & Rive animations", wide: true },
  { id: "animate", icon: "✨", label: "Animate", title: "Entrances & motion", wide: true },
  ...PRINT_TABS.slice(5),
];

export function ReplayBtn({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="rounded-full bg-amber-500/90 px-3 py-1 text-xs font-bold text-black hover:bg-amber-400" title="Replay all motion, entrances and smoke on the canvas">
      ▶ Replay
    </button>
  );
}
