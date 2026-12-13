"use client";

/**
 * AdminTopNav (Slice 65)
 *
 * Replaces the left sidebar with a full-width TOP tab bar. Each nav group is a
 * tab; hovering/clicking a tab opens a dropdown of that group's items. The
 * active group tab is highlighted based on the current path.
 *
 * - Permission gating is unchanged (filter by `can(role, item.permission)`).
 * - Grouping/active logic is delegated to the pure admin-nav-core helpers.
 * - Mobile: the tab bar collapses into a single "Menu" button that expands an
 *   accordion of all groups (no hover on touch), so every destination stays
 *   reachable on a phone (supports the owner's mobile-friendly goal).
 */

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useEffect, useRef, useState } from "react";
import { greenwayBusiness } from "@/content/business";
import { adminNav, navGroups, type AdminNavItem } from "./admin-nav-data";
import { NavGlyph } from "./nav-glyphs";
import { can, type Permission } from "@/lib/auth/roles";
import type { StaffRole } from "@/lib/supabase/types";
import {
  buildNavGroups,
  isHrefActive,
  initialsFrom,
  subgroupHeaderAt,
  subgroupSections,
  MEGA_MIN_SECTIONS,
} from "./admin-nav-core";

type Props = {
  role: StaffRole;
  fullName: string;
  email: string;
  /**
   * AN-6: badge labels keyed by nav-item href (e.g. { "/admin/registers":
   * "3" } for pending POS exceptions). Fetched server-side by the admin
   * layout; absent/empty means no badges render. Data-driven so future
   * counts (approvals, recalls…) reuse the same plumbing.
   */
  badges?: Record<string, string>;
};

/** Small attention chip rendered next to a nav label / group tab. */
function BadgeChip({ label }: { label: string }) {
  return (
    <span
      aria-label={`${label} pending`}
      className="ml-1 inline-flex min-w-[1.1rem] items-center justify-center rounded-full bg-[var(--admin-orange)] px-1.5 py-0.5 text-[9px] font-bold leading-none text-white"
    >
      {label}
    </span>
  );
}

/** First badge found among a group's items (drives the group-tab chip). */
function groupBadge(
  items: { href: string }[],
  badges: Record<string, string> | undefined,
): string | null {
  if (!badges) return null;
  for (const it of items) {
    const b = badges[it.href];
    if (b) return b;
  }
  return null;
}

/**
 * Groups that render as a single direct-link TAB instead of a dropdown.
 * The group's first (only) visible item supplies the href/label/icon. This
 * keeps the nav data-driven (admin-nav-data.ts remains the single source of
 * truth) while letting a group like "Reports" behave as a plain button.
 */
const DIRECT_LINK_GROUPS = new Set<AdminNavItem["group"]>(["Dashboard", "Reports", "CCRS", "Medical"]);

/**
 * Optional tab label for a direct-link group. By default the tab shows the
 * group name; R69 made "Dashboard" a single "Online Orders" button (Loyalty
 * signups moved to CRM), so the tab says what it opens.
 */
const DIRECT_LINK_LABELS: Partial<Record<AdminNavItem["group"], string>> = {
  Dashboard: "Online Orders",
};
function directLinkLabel(group: string): string {
  return DIRECT_LINK_LABELS[group as AdminNavItem["group"]] ?? group;
}

function Wordmark() {
  return (
    <Link href="/admin" className="flex items-center gap-2" aria-label="Greenway Marijuana Admin home">
      {/* Same fancy script wordmark used on the public site (single source of
          truth via greenwayBusiness.assets.wordmark). Transparent PNG, so it
          sits cleanly on the dark admin bar. */}
      <Image
        src={greenwayBusiness.assets.wordmark}
        alt="Greenway Marijuana"
        width={5891}
        height={1170}
        priority
        className="h-6 w-auto object-contain sm:h-7"
        sizes="(min-width: 640px) 180px, 150px"
      />
      <span className="hidden rounded-[var(--admin-radius-sm)] bg-[var(--admin-gold-soft)] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em] text-[var(--admin-gold)] sm:inline">
        Admin
      </span>
    </Link>
  );
}

export function AdminTopNav({ role, fullName, email, badges }: Props) {
  const pathname = usePathname();
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const barRef = useRef<HTMLDivElement | null>(null);
  // Hover-intent: delay closing so the pointer can travel from the tab to its
  // dropdown without the menu vanishing (the previous bug). A short grace
  // period + no dead-space gap keeps the menu comfortably usable.
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelClose = () => {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  };
  const openGroupNow = (group: string) => {
    cancelClose();
    setOpenGroup(group);
  };
  const scheduleClose = (group: string) => {
    cancelClose();
    closeTimer.current = setTimeout(() => {
      setOpenGroup((cur) => (cur === group ? null : cur));
    }, 220);
  };

  // Clear any pending timer on unmount.
  useEffect(() => () => cancelClose(), []);

  const visible = adminNav.filter((item) => can(role, item.permission as Permission));
  const groups = buildNavGroups<AdminNavItem>(visible, navGroups, pathname);
  const initials = initialsFrom(fullName || email);

  // Close the open dropdown on outside click or Escape.
  useEffect(() => {
    if (!openGroup) return;
    function onDown(e: MouseEvent) {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenGroup(null);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpenGroup(null);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [openGroup]);

  const closeMenus = () => {
    setOpenGroup(null);
    setMobileOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--admin-border)] bg-[var(--admin-canvas)]/90 backdrop-blur">
      <div className="flex items-center gap-4 px-4 py-2.5 sm:px-6">
        <Wordmark />

        {/* Desktop tab bar */}
        <nav ref={barRef} className="relative ml-2 hidden flex-1 items-center gap-0.5 lg:flex">
          {groups.map((g) => {
            // Direct-link group: render as a single tab that navigates straight
            // to its item (no dropdown). Uses the group's first visible item.
            if (DIRECT_LINK_GROUPS.has(g.group as AdminNavItem["group"])) {
              const item = g.items[0];
              if (!item) return null;
              return (
                <Link
                  key={g.group}
                  href={item.href}
                  onClick={closeMenus}
                  className={`admin-focus flex items-center gap-1.5 rounded-[var(--admin-radius)] px-3 py-2 text-sm font-medium transition ${
                    g.active
                      ? "bg-[var(--admin-accent-soft)] text-[var(--admin-accent)]"
                      : "text-[var(--admin-text-muted)] hover:bg-white/5 hover:text-[var(--admin-text)]"
                  }`}
                >
                  <span className="text-xs opacity-80" aria-hidden="true">
                    <NavGlyph item={item} />
                  </span>
                  {directLinkLabel(g.group)}
                </Link>
              );
            }

            const isOpen = openGroup === g.group;
            return (
              <div
                key={g.group}
                className="relative"
                onMouseEnter={() => openGroupNow(g.group)}
                onMouseLeave={() => scheduleClose(g.group)}
              >
                <button
                  type="button"
                  aria-haspopup="true"
                  aria-expanded={isOpen}
                  onClick={() => setOpenGroup((cur) => (cur === g.group ? null : g.group))}
                  className={`admin-focus flex items-center gap-1.5 rounded-[var(--admin-radius)] px-3 py-2 text-sm font-medium transition ${
                    g.active
                      ? "bg-[var(--admin-accent-soft)] text-[var(--admin-accent)]"
                      : "text-[var(--admin-text-muted)] hover:bg-white/5 hover:text-[var(--admin-text)]"
                  }`}
                >
                  {g.group}
                  {(() => {
                    const b = groupBadge(g.items, badges);
                    return b ? <BadgeChip label={b} /> : null;
                  })()}
                  <span
                    className={`text-[9px] opacity-70 transition-transform ${isOpen ? "rotate-180" : ""}`}
                    aria-hidden="true"
                  >
                    ▾
                  </span>
                </button>

                {isOpen && (
                  <div
                    role="menu"
                    onMouseEnter={() => openGroupNow(g.group)}
                    onMouseLeave={() => scheduleClose(g.group)}
                    /* pt-2 acts as an invisible bridge from the tab to the
                       menu so the pointer never crosses a dead gap. */
                    className={`absolute top-full z-50 min-w-[15rem] pt-2 ${subgroupSections(g.items).length >= MEGA_MIN_SECTIONS ? "right-0" : "left-0"}`}
                  >
                  {(() => {
                    const sections = subgroupSections(g.items);
                    if (sections.length < MEGA_MIN_SECTIONS) return null;
                    // P3: mega panel — modules side by side so a 30-item menu fits one screen.
                    return (
                      <div className="w-[min(54rem,calc(100vw-2rem))] columns-3 gap-1 rounded-[var(--admin-radius)] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-2 shadow-xl">
                        {sections.map((sec) => (
                          <div key={sec.title ?? "_"} className="mb-2 break-inside-avoid">
                            {sec.title && (
                              <p role="presentation" className="px-2.5 pb-1 pt-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--admin-text-faint)]">
                                {sec.title}
                              </p>
                            )}
                            {sec.items.map((item) => {
                              const active = isHrefActive(item.href, pathname);
                              return (
                                <Link
                                  key={item.href}
                                  href={item.href}
                                  role="menuitem"
                                  onClick={closeMenus}
                                  className={`flex items-center gap-2.5 rounded-[var(--admin-radius-sm)] px-2.5 py-1.5 text-sm transition ${
                                    active
                                      ? "bg-[var(--admin-accent-soft)] font-medium text-[var(--admin-accent)]"
                                      : "text-[var(--admin-text-muted)] hover:bg-white/5 hover:text-[var(--admin-text)]"
                                  }`}
                                >
                                  <span className="w-4 text-center text-xs opacity-80"><NavGlyph item={item} /></span>
                                  <span className="flex-1">{item.label}</span>
                                  {badges?.[item.href] && <BadgeChip label={badges[item.href]} />}
                                </Link>
                              );
                            })}
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                  {subgroupSections(g.items).length < MEGA_MIN_SECTIONS && (
                  <div className="rounded-[var(--admin-radius)] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-1.5 shadow-xl">
                    {g.items.map((item, idx) => {
                      const active = isHrefActive(item.href, pathname);
                      const sub = subgroupHeaderAt(g.items, idx);
                      return (
                        <Fragment key={item.href}>
                        {sub && (
                          <p
                            role="presentation"
                            className={`px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--admin-text-faint)] ${idx > 0 ? "mt-1.5 border-t border-[var(--admin-border)] pt-2" : "pt-1"}`}
                          >
                            {sub}
                          </p>
                        )}
                        <Link
                          href={item.href}
                          role="menuitem"
                          onClick={closeMenus}
                          className={`flex items-center gap-2.5 rounded-[var(--admin-radius-sm)] px-2.5 py-2 text-sm transition ${
                            active
                              ? "bg-[var(--admin-accent-soft)] font-medium text-[var(--admin-accent)]"
                              : "text-[var(--admin-text-muted)] hover:bg-white/5 hover:text-[var(--admin-text)]"
                          }`}
                        >
                          <span className="w-4 text-center text-xs opacity-80"><NavGlyph item={item} /></span>
                          <span className="flex-1">{item.label}</span>
                          {badges?.[item.href] && <BadgeChip label={badges[item.href]} />}
                          {item.comingSoon && (
                            <span className="rounded bg-white/10 px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-[var(--admin-text-faint)]">
                              Soon
                            </span>
                          )}
                        </Link>
                        </Fragment>
                      );
                    })}
                  </div>
                  )}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        <div className="flex-1 lg:hidden" />

        {/* Account chip + sign out (desktop).
            books-overhaul F-NAV-OVERFLOW: the name/email block, "Change my
            password" and "Sign out" sat inline (335px) beside a 1163px menu,
            so every admin page was 1620px wide on a 1440px screen and the
            right edge was cut off. They now live in a small menu behind the
            initials chip. */}
        <details className="group relative hidden shrink-0 lg:block" data-testid="admin-account-menu">
          <summary
            className="admin-focus flex h-8 w-8 cursor-pointer list-none items-center justify-center rounded-full bg-[var(--admin-accent-soft)] text-xs font-bold text-[var(--admin-accent)] [&::-webkit-details-marker]:hidden"
            title={fullName || email}
            aria-label="Account menu"
          >
            {initials}
          </summary>
          <div className="absolute right-0 top-full z-50 mt-2 w-60 rounded-[var(--admin-radius)] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-3 shadow-xl">
            <p className="truncate text-xs font-medium text-[var(--admin-text)]">{fullName || email}</p>
            <p className="truncate text-[10px] text-[var(--admin-text-faint)]">{email}</p>
            <a
              href="/admin/account/set-password"
              className="mt-3 block text-xs text-[var(--admin-text-muted)] hover:text-[var(--admin-text)]"
            >
              Change my password
            </a>
            <form action="/admin/logout" method="post" className="mt-2">
              <button
                type="submit"
                className="admin-focus w-full rounded-[var(--admin-radius)] border border-[var(--admin-border)] px-3 py-1.5 text-xs font-medium text-[var(--admin-text-muted)] transition hover:border-[var(--admin-orange)]/40 hover:text-[var(--admin-orange)]"
              >
                Sign out
              </button>
            </form>
          </div>
        </details>

        {/* Mobile toggle */}
        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          className="admin-focus rounded-[var(--admin-radius)] border border-[var(--admin-border-strong)] px-3 py-1.5 text-sm text-[var(--admin-text)] lg:hidden"
          aria-label="Toggle menu"
          aria-expanded={mobileOpen}
        >
          {mobileOpen ? "Close ✕" : "Menu ☰"}
        </button>
      </div>

      {/* Mobile accordion */}
      {mobileOpen && (
        <div className="max-h-[70vh] overflow-y-auto border-t border-[var(--admin-border)] px-3 py-3 lg:hidden">
          <div className="mb-3 flex items-center gap-3 rounded-[var(--admin-radius)] border border-[var(--admin-border)] px-3 py-2">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--admin-accent-soft)] text-sm font-bold text-[var(--admin-accent)]">
              {initials}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-[var(--admin-text)]">{fullName || email}</p>
              <p className="truncate text-xs text-[var(--admin-text-faint)]">{email}</p>
              <a href="/admin/account/set-password" className="text-[11px] text-[var(--admin-accent)] underline">
                Change my password
              </a>
            </div>
            <form action="/admin/logout" method="post">
              <button
                type="submit"
                className="admin-focus rounded-[var(--admin-radius)] border border-[var(--admin-border)] px-2.5 py-1.5 text-xs font-medium text-[var(--admin-text-muted)] hover:border-[var(--admin-orange)]/40 hover:text-[var(--admin-orange)]"
              >
                Sign out
              </button>
            </form>
          </div>
          <div className="flex flex-col gap-4">
            {groups.map((g) => {
              // Direct-link group on mobile: a single link, no section header.
              if (DIRECT_LINK_GROUPS.has(g.group as AdminNavItem["group"])) {
                const item = g.items[0];
                if (!item) return null;
                const active = isHrefActive(item.href, pathname);
                return (
                  <Link
                    key={g.group}
                    href={item.href}
                    onClick={closeMenus}
                    className={`flex items-center gap-2.5 rounded-[var(--admin-radius)] px-2.5 py-2 text-sm transition ${
                      active
                        ? "bg-[var(--admin-accent-soft)] font-medium text-[var(--admin-accent)]"
                        : "text-[var(--admin-text-muted)] hover:bg-white/5 hover:text-[var(--admin-text)]"
                    }`}
                  >
                    <span className="w-4 text-center text-xs opacity-80"><NavGlyph item={item} /></span>
                    <span className="flex-1">{directLinkLabel(g.group)}</span>
                  </Link>
                );
              }
              return (
              <div key={g.group}>
                <p className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--admin-text-faint)]">
                  {g.group}
                </p>
                <ul className="flex flex-col gap-0.5">
                  {g.items.map((item, idx) => {
                    const active = isHrefActive(item.href, pathname);
                    const sub = subgroupHeaderAt(g.items, idx);
                    return (
                      <li key={item.href}>
                        {sub && (
                          <p className={`px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--admin-accent)] ${idx > 0 ? "mt-2" : ""}`}>
                            {sub}
                          </p>
                        )}
                        <Link
                          href={item.href}
                          onClick={closeMenus}
                          className={`flex items-center gap-2.5 rounded-[var(--admin-radius)] px-2.5 py-2 text-sm transition ${
                            active
                              ? "bg-[var(--admin-accent-soft)] font-medium text-[var(--admin-accent)]"
                              : "text-[var(--admin-text-muted)] hover:bg-white/5 hover:text-[var(--admin-text)]"
                          }`}
                        >
                          <span className="w-4 text-center text-xs opacity-80"><NavGlyph item={item} /></span>
                          <span className="flex-1">{item.label}</span>
                          {badges?.[item.href] && <BadgeChip label={badges[item.href]} />}
                          {item.comingSoon && (
                            <span className="rounded bg-white/10 px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-[var(--admin-text-faint)]">
                              Soon
                            </span>
                          )}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
              );
            })}
          </div>
        </div>
      )}
    </header>
  );
}
