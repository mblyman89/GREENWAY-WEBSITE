p = "src/app/admin/books/cash-moves/page.tsx"
s = open(p).read()
s = s.replace('import { draftAtmLoadAction, draftTillOpenAction } from "./actions";',
 'import { draftAtmLoadAction, draftTillOpenAction } from "./actions";\nimport { PageTabs } from "@/components/admin/ui/PageTabs";\nimport { resolveTab, type TabSpec } from "@/lib/admin/page-tabs-core";')
s = s.replace('searchParams: Promise<{ ok?: string; error?: string }>;', 'searchParams: Promise<{ ok?: string; error?: string; tab?: string }>;')
s = s.replace('''  const sessions = await recentSessions(30);
''', '''  const sessions = await recentSessions(30);
  const tabs: TabSpec[] = [
    { key: "floats", label: "Drawer floats", count: sessions.length || undefined },
    { key: "atm", label: "ATM loads" },
  ];
  const tab = resolveTab(tabs, { tab: sp.tab }, "floats");
''', 1)
s = s.replace('''text-white/85">{sp.error}</div> : null}

      <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <h2 className="text-sm font-semibold text-white">1. Drawer float''', '''text-white/85">{sp.error}</div> : null}

      <PageTabs base="/admin/books/cash-moves" tabs={tabs} active={tab} keep={sp} allow={[]} ariaLabel="Cash move views" />

      {tab === "floats" ? (
      <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <h2 className="text-sm font-semibold text-white">Drawer float''')
s = s.replace('''      </section>

      <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <h2 className="text-sm font-semibold text-white">2. ATM loaded''', '''      </section>
      ) : null}

      {tab === "atm" ? (
      <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <h2 className="text-sm font-semibold text-white">ATM loaded''')
s = s.replace('''        </form>
      </section>
    </div>''', '''        </form>
      </section>
      ) : null}
    </div>''')
assert s.count('tab === "') == 2 and s.count(") : null}") >= 2
open(p, "w").write(s)
print("ok")
