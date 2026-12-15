import type { ReactNode } from "react";

/**
 * books-overhaul (owner 2026-12-13: "the help should be secondary in separate
 * tabs, so the main page is clean"). The body of a books page's Help tab:
 * readable line length, muted, generous spacing. Tabs themselves use the S27
 * PageTabs primitive (src/components/admin/ui/PageTabs.tsx) — no new tab strip.
 */
export function HelpProse({ children }: { children: ReactNode }) {
  return <div className="max-w-3xl space-y-5 text-sm leading-relaxed text-white/70">{children}</div>;
}
