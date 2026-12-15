p = "src/app/admin/books/intercompany/page.tsx"
s = open(p).read()
def rep(a, b):
    global s
    assert s.count(a) == 1, a[:70]
    s = s.replace(a, b)
rep('import { draftTransferAction } from "./actions";',
    'import { draftTransferAction } from "./actions";\nimport { PageTabs } from "@/components/admin/ui/PageTabs";\nimport { resolveTab, type TabSpec } from "@/lib/admin/page-tabs-core";')
rep('searchParams: Promise<{ ok?: string; error?: string }>;', 'searchParams: Promise<{ ok?: string; error?: string; tab?: string }>;')
rep('''  const amount = (p: (typeof rows)[number]) => Math.max(0, ...p.linesA.map((l) => l.amountCents));
''', '''  const amount = (p: (typeof rows)[number]) => Math.max(0, ...p.linesA.map((l) => l.amountCents));
  const toStore = rows.filter((p) => p.kind === "intercompany");
  const toOwner = rows.filter((p) => p.kind === "distribution");
  const other = rows.filter((p) => p.kind !== "intercompany" && p.kind !== "distribution");
  const tabs: TabSpec[] = [
    { key: "store", label: "To the store (6048)", count: toStore.length },
    { key: "owner", label: "To you (3557)", count: toOwner.length },
    ...(other.length ? [{ key: "other", label: "Can't tell", count: other.length, attention: true } as TabSpec] : []),
    { key: "help", label: "Help" },
  ];
  const tab = resolveTab(tabs, { tab: sp.tab }, "store");
  const shown = tab === "owner" ? toOwner : tab === "other" ? other : toStore;
''')
rep('''        <p className="mt-1 max-w-3xl text-xs text-white/60">
          Money leaving the ATM account (6228). A transfer''', '''        <p className="mt-1 text-sm text-white/50">Money leaving the ATM account (6228). Each Draft button makes drafts only.</p>
      </div>
      <PageTabs base="/admin/books/intercompany" tabs={tabs} active={tab} keep={sp} allow={[]} ariaLabel="Intercompany views" />
      {tab === "help" ? (
      <div className="max-w-3xl rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <p className="text-sm text-white/65">
          Money leaving the ATM account (6228). A transfer''')
rep('''          to Post.
        </p>
      </div>''', '''          to Post.
        </p>
      </div>
      ) : null}''')
rep('''      <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <h2 className="text-sm font-semibold text-white">Transfers out of 6228 ({rows.length})</h2>''', '''      {tab !== "help" ? (
      <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <h2 className="text-sm font-semibold text-white">Transfers out of 6228 ({shown.length})</h2>''')
rep('{rows.map((p, i) => (', '{shown.map((p, i) => (')
rep('''        </table>
      </section>
    </div>''', '''        </table>
      </section>
      ) : null}
    </div>''')
open(p, "w").write(s)
print("ok")
