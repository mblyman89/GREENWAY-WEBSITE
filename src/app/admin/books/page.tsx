/**
 * src/app/admin/books/page.tsx   (CLEAN-POLISH-1)
 *
 * ACCOUNTING HOME. The front door to the books: the one thing to do next, what
 * must be paid or filed and by when, the next paydays, the order the work goes
 * in, and every accounting screen by name.
 *
 * Owner, verbatim (2026-12-24): "Ease of use is big important. I need a user
 * friendly and well organized process and work flow. It should all work and
 * flow naturally, so I can work through all tasks."
 *
 * Read-only. The facts come from books-home.ts, the wording and order from the
 * tested core (books-home-core.ts), the screen list from the menu itself.
 */
import Link from "next/link";

import { subgroupSections } from "@/components/admin/admin-nav-core";
import { adminNav } from "@/components/admin/admin-nav-data";
import { requireBooksAccess } from "@/lib/accounting/books-access";
import { formatMoney } from "@/lib/accounting/books-health-core";
import { getBooksHome } from "@/lib/accounting/books-home";
import { HOME_HORIZON_DAYS, ROUTINES, dueWords, type DueItem } from "@/lib/accounting/books-home-core";
import { shortDay } from "@/lib/payroll/pay-schedule-core";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

const CARD = "rounded-2xl border border-white/10 bg-white/[0.02] p-5";
const PILL = "rounded-full border border-white/15 px-3 py-1 text-xs text-white/70 hover:text-white";

function dueTone(days: number): string {
  if (days < 0) return "border-red-400/40 bg-red-400/10 text-red-200";
  if (days <= 7) return "border-amber-400/40 bg-amber-400/10 text-amber-200";
  return "border-white/20 bg-white/5 text-white/60";
}

function DueRow({ item }: { item: DueItem }) {
  return (
    <li className="border-t border-white/10 py-3 first:border-t-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="text-sm font-semibold text-white">
          {item.title} <span className="font-normal text-white/60">{item.forWhat}</span>
        </p>
        <span className={`rounded-full border px-2 py-0.5 text-xs ${dueTone(item.daysUntilDue)}`}>
          {shortDay(item.dueDate)}, {dueWords(item.daysUntilDue)}
        </span>
      </div>
      {item.amountCents !== null ? <p className="mt-1 text-sm text-white">{formatMoney(item.amountCents)}</p> : null}
      {item.amountNote ? <p className="text-xs text-white/50">{item.amountNote}</p> : null}
      <p className="mt-1 max-w-3xl text-sm text-white/60">{item.how}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Link href={item.href} className={PILL}>{item.hrefLabel} →</Link>
        {item.signOff ? <Link href="/admin/compliance/calendar" className={PILL}>Already filed? Mark it done →</Link> : null}
      </div>
    </li>
  );
}

export default async function BooksHomePage() {
  await requireBooksAccess();
  if (!isSupabaseServiceConfigured) {
    return <div className="p-6 text-sm text-white/50">Supabase isn&apos;t configured, so the books are unavailable.</div>;
  }
  const home = await getBooksHome();
  const now = home.walk?.now ?? null;
  const modules = subgroupSections(adminNav.filter((i) => i.group === "Accounting" && i.href !== "/admin/books"));

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-xl font-semibold text-white">Accounting</h1>
        <p className="max-w-3xl text-sm text-white/60">Start here. Do the step below, check what is due, then follow the routine for the day.</p>
      </header>

      {home.unread.length > 0 ? (
        <div role="alert" className="rounded-2xl border border-red-400/40 bg-red-400/10 p-4 text-sm text-red-100">
          <p className="font-semibold">Some things could not be read, so this page may be missing a deadline. Reload it. If it stays, check the Compliance Calendar.</p>
          <ul className="mt-1 list-disc pl-5">{home.unread.map((u) => <li key={u}>{u}</li>)}</ul>
        </div>
      ) : null}

      <section className="rounded-2xl border border-white/15 bg-white/[0.04] p-5" data-testid="books-home-next">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold text-white">Do this next</h2>
          {home.walk ? <span className="text-xs text-white/50">{home.walk.done} of {home.walk.total} checks green</span> : null}
        </div>
        {now ? (
          <>
            <h3 className="mt-2 text-sm font-semibold text-white">{now.title}</h3>
            <p className="mt-1 text-sm text-white/70">{now.summary}</p>
            {now.steps.length > 0 ? (
              <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-white/80">{now.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
            ) : null}
          </>
        ) : (
          <p className="mt-2 text-sm text-white/70">
            {home.walk ? "Nothing in the books needs doing today." : "The checks could not run. Open Books Health and try again."}
          </p>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          {(now?.links ?? []).map((l) => <Link key={l.href} href={l.href} className={PILL}>{l.label} →</Link>)}
          <Link href="/admin/books/health" className={PILL}>See every step →</Link>
        </div>
      </section>

      <section className={CARD} data-testid="books-home-due">
        <h2 className="text-base font-semibold text-white">Pay or file, next {HOME_HORIZON_DAYS} days</h2>
        <p className="text-xs text-white/50">Late first. A return stays here until you mark it done, even if you already paid it.</p>
        {home.due.length > 0 ? (
          <ul className="mt-2">{home.due.map((d) => <DueRow key={d.key} item={d} />)}</ul>
        ) : (
          <p className="mt-2 text-sm text-white/70">
            {home.unread.length > 0 ? "Nothing was found, but not everything could be read. See the red box above." : "Nothing is due."}
          </p>
        )}
        {home.otherLate > 0 ? (
          <p className="mt-3 border-t border-white/10 pt-3 text-sm text-white/70">
            {home.otherLate} other compliance {home.otherLate === 1 ? "job is" : "jobs are"} not ticked off (CCRS weeks, cameras, badges).{" "}
            <Link href="/admin/compliance/calendar" className="underline">Open the Compliance Calendar</Link>
          </p>
        ) : null}
      </section>

      {home.paydays.length > 0 ? (
        <section className={CARD} data-testid="books-home-paydays">
          <h2 className="text-base font-semibold text-white">Next paydays from this system</h2>
          <ul className="mt-2 space-y-1 text-sm text-white/80">
            {home.paydays.map((p) => (
              <li key={p.payDate}>
                <span className="font-semibold text-white">{shortDay(p.payDate)}</span>, for work {shortDay(p.startDate)} to {shortDay(p.endDate)}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className={CARD} data-testid="books-home-routines">
        <h2 className="text-base font-semibold text-white">The routine</h2>
        <p className="text-xs text-white/50">Open the one you need and work from the top. The order matters.</p>
        <div className="mt-3 space-y-2">
          {ROUTINES.map((r) => (
            <details key={r.id} className="rounded-xl border border-white/10 p-3">
              <summary className="cursor-pointer text-sm font-semibold text-white">{r.when}</summary>
              <p className="mt-2 text-sm text-white/60">{r.intro}</p>
              <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm text-white/80">
                {r.steps.map((s) => (
                  <li key={s.do}>
                    {s.do} <Link href={s.href} className="text-[var(--admin-accent)] hover:underline">{s.label}</Link>
                    <span className="block text-xs text-white/50">{s.why}</span>
                  </li>
                ))}
              </ol>
            </details>
          ))}
        </div>
      </section>

      <section className={CARD} data-testid="books-home-screens">
        <h2 className="text-base font-semibold text-white">Every accounting screen</h2>
        <div className="mt-3 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {modules.map((m) => (
            <div key={m.title ?? "other"}>
              <h3 className="text-xs font-semibold text-white/50">{m.title}</h3>
              <ul className="mt-1 space-y-1 text-sm">
                {m.items.map((i) => (
                  <li key={i.href}>
                    <Link href={i.href} className="text-white/80 hover:text-white hover:underline"><span aria-hidden="true">{i.icon}</span> {i.label}</Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
