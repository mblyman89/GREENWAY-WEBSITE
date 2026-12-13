p = "src/app/admin/books/periods/page.tsx"
s = open(p).read()
s = s.replace('import { closePeriodAction, reopenPeriodAction, reverseJournalAction } from "./actions";',
 'import { closePeriodAction, reopenPeriodAction, reverseJournalAction } from "./actions";\nimport { PageTabs } from "@/components/admin/ui/PageTabs";\nimport { resolveTab, type TabSpec } from "@/lib/admin/page-tabs-core";')
s = s.replace('searchParams: Promise<{ year?: string; ok?: string; error?: string }>;',
 'searchParams: Promise<{ year?: string; ok?: string; error?: string; tab?: string; books?: string }>;')
s = s.replace('''  const res = await listPeriods(year);
''', '''  const res = await listPeriods(year);
  // books-overhaul: one set of books at a time (48 rows -> 12). "all" keeps the old view.
  const books = (ENTITIES as readonly string[]).includes(sp.books ?? "") ? (sp.books as string) : sp.books === "all" ? "all" : "greenway";
  const rows = res.ok ? res.rows.filter((r) => books === "all" || r.entityCode === books) : [];
  const waiting = rows.reduce((n, r) => n + (r.drafts > 0 ? 1 : 0), 0);
  const tabs: TabSpec[] = [
    { key: "months", label: "Months", count: waiting || undefined, attention: waiting > 0 },
    { key: "reverse", label: "Reverse an entry" },
  ];
  const tab = resolveTab(tabs, { tab: sp.tab }, "months");
''', 1)
s = s.replace('''      {sp.error ? <div className="rounded-xl border border-red-500/30 bg-red-500/[0.06] px-4 py-2 text-xs font-bold text-red-200">{sp.error}</div> : null}
''', '''      {sp.error ? <div className="rounded-xl border border-red-500/30 bg-red-500/[0.06] px-4 py-2 text-xs font-bold text-red-200">{sp.error}</div> : null}

      <PageTabs base="/admin/books/periods" tabs={tabs} active={tab} keep={sp} allow={["year", "books"]} ariaLabel="Periods views" />
''')
s = s.replace('''      <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
        <h2 className="text-sm font-black text-white">Reverse a posted entry</h2>''', '''      {tab === "reverse" ? (
      <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
        <h2 className="text-sm font-black text-white">Reverse a posted entry</h2>''')
s = s.replace('''        </form>
      </section>

      <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
        <div className="flex items-center gap-3">
          <h2 className="text-sm font-black text-white">Months in {year}</h2>
          <a className="text-xs text-white/50 underline" href={`?year=${year - 1}`}>{year - 1}</a>
          <a className="text-xs text-white/50 underline" href={`?year=${year + 1}`}>{year + 1}</a>
        </div>''', '''        </form>
      </section>
      ) : null}

      {tab === "months" ? (
      <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-sm font-black text-white">Months in {year}</h2>
          <a className="text-xs text-white/50 underline" href={`?year=${year - 1}&books=${books}`}>{year - 1}</a>
          <a className="text-xs text-white/50 underline" href={`?year=${year + 1}&books=${books}`}>{year + 1}</a>
          <span className="ml-auto flex flex-wrap gap-1.5">
            {[...ENTITIES, "all"].map((e) => (
              <a
                key={e}
                href={`?year=${year}&books=${e}`}
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${e === books ? "border-[var(--admin-accent)]/50 bg-[var(--admin-accent)]/15 text-white" : "border-white/10 text-white/55 hover:text-white"}`}
              >
                {e === "all" ? "All books" : e}
              </a>
            ))}
          </span>
        </div>''')
s = s.replace('''              {res.rows
                .slice()''', '''              {rows
                .slice()''')
s = s.replace('''          </table>
        )}
      </section>
    </div>''', '''          </table>
        )}
      </section>
      ) : null}
    </div>''')
assert s.count('tab === "') == 2 and "{rows\n" in s
open(p, "w").write(s)
print("ok")
