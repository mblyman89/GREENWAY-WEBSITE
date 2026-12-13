import re
p = "src/app/admin/books/bills/page.tsx"
L = open(p).read().split("\n")
# locate section starts (lines beginning with 6 spaces + <section) inside BillsPage
starts = [i for i, l in enumerate(L) if l.startswith("      <section")]
ends = [i for i, l in enumerate(L) if l.startswith("      </section>")]
assert len(starts) == 6 and len(ends) == 6, (starts, ends)
# order: plain, walk, map, trap, sources, two-numbers
groups = {"plain": [0, 3, 5], "walk": [1, 2], "sources": [4]}
out = []
for i, l in enumerate(L):
    for g, idxs in groups.items():
        for k in idxs:
            if i == starts[k]:
                out.append(f'      {{tab === "{g}" ? (')
    out.append(l)
    for g, idxs in groups.items():
        for k in idxs:
            if i == ends[k]:
                out.append("      ) : null}")
s = "\n".join(out)
s = s.replace('import { DecisionTreeWalker, TreatmentMap } from "./Section280EExplainer";',
  'import { DecisionTreeWalker, TreatmentMap } from "./Section280EExplainer";\nimport { PageTabs } from "@/components/admin/ui/PageTabs";\nimport { resolveTab, type TabSpec } from "@/lib/admin/page-tabs-core";', 1)
s = s.replace('''export default async function BillsPage() {
  await requireBooksAccess();
''', '''export default async function BillsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  await requireBooksAccess();
  const sp = await searchParams;
  const tabs: TabSpec[] = [
    { key: "walk", label: "Walk a bill" },
    { key: "plain", label: "Plain English" },
    { key: "sources", label: "Sources" },
  ];
  const tab = resolveTab(tabs, { tab: sp.tab }, "walk");
''', 1)
s = s.replace('''      </header>
''', '''      </header>

      <PageTabs base="/admin/books/bills" tabs={tabs} active={tab} keep={sp} allow={[]} ariaLabel="Vendor bills views" />
''', 1)
assert s.count("PageTabs base") == 1 and s.count('{tab === "') == 6
open(p, "w").write(s)
print("ok")
