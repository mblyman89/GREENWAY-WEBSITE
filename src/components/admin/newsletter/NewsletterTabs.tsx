import Link from "next/link";

/** D292: Newsletter Studio tabs (the editor, the Send Center, the shared header & footer). */
const TABS = [
  { id: "studio", label: "🎨 Studio", href: "/admin/newsletter" },
  { id: "send", label: "✉️ Send Center", href: "/admin/newsletter/send" },
  { id: "frame", label: "🧱 Header & footer", href: "/admin/newsletter/frame" },
] as const;

export function NewsletterTabs({ active, id }: { active: (typeof TABS)[number]["id"]; id?: string | null }) {
  return (
    <nav aria-label="Newsletter Studio" className="flex flex-wrap gap-1 border-b border-[var(--admin-border)] px-3 pt-3 sm:px-4">
      {TABS.map((t) => {
        const on = t.id === active;
        const href = id && t.id !== "frame" ? `${t.href}?${t.id === "send" ? "selected" : "id"}=${id}` : t.href;
        return (
          <Link
            key={t.id}
            href={href}
            aria-current={on ? "page" : undefined}
            className={`rounded-t-[var(--admin-radius-sm)] px-4 py-2 text-sm font-semibold ${on ? "bg-[var(--admin-accent)] text-black" : "text-[var(--admin-text-muted)] hover:text-[var(--admin-text)]"}`}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
